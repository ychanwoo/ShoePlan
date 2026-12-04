from asyncio import CancelledError
from functools import lru_cache
from hashlib import file_digest
from hmac import compare_digest
from io import BytesIO
import json
import logging
import os
from pathlib import Path
from time import perf_counter
import zlib
from typing import Optional

from anyio import CapacityLimiter, WouldBlock
import numpy as np
import onnxruntime as ort
from fastapi import APIRouter, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import ClientDisconnect


INPUT_SIZE = 768
MAX_DETECTIONS = 300
RGB_BYTES = INPUT_SIZE * INPUT_SIZE * 3
BATCH_SIZE = 4
NMS_IOU_THRESHOLD = 0.5
CANDIDATE_CONFIDENCE = 0.15
RESULT_CONFIDENCE = 0.3
MODEL_CLASSES = ["inside", "insufficient", "neutral", "outside"]
MODEL_PATH = Path(os.getenv("MODEL_PATH", "models/best.onnx"))
if not MODEL_PATH.exists():
    repo_model_path = Path(__file__).resolve().parent.parent / "models" / "best.onnx"
    if repo_model_path.exists():
        MODEL_PATH = repo_model_path

app = FastAPI(title="ShoePlan Outsole Model API")
session: Optional[ort.InferenceSession] = None
inference_token = os.environ.get("OUTSOLE_INFERENCE_TOKEN")
inference_capacity = CapacityLimiter(1)
inference_log = logging.getLogger("uvicorn.error")


class InferenceRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def protected(request: Request):
            started = perf_counter()
            status = 500
            outcome = "error"
            acquired = False
            try:
                if not inference_token:
                    status, outcome = 503, "misconfigured"
                    raise HTTPException(status, "Inference is unavailable.")

                credentials = request.headers.getlist("authorization")
                if len(credentials) != 1 or not compare_digest(
                    credentials[0].encode(), f"Bearer {inference_token}".encode()
                ):
                    status, outcome = 401, "unauthorized"
                    raise HTTPException(status, "Invalid inference credentials.", headers={"WWW-Authenticate": "Bearer"})

                try:
                    inference_capacity.acquire_nowait()
                    acquired = True
                except WouldBlock:
                    status, outcome = 503, "busy"
                    raise HTTPException(status, "Inference is busy.", headers={"Retry-After": "5"}) from None

                response = await handler(request)
                status, outcome = response.status_code, "success"
                return response
            except StarletteHTTPException as error:
                if acquired:
                    status = error.status_code
                    outcome = "invalid_input" if 400 <= status < 500 else "error"
                raise
            except RequestValidationError:
                status, outcome = 422, "invalid_input"
                raise
            except ClientDisconnect:
                status, outcome = 499, "disconnected"
                raise HTTPException(status, "Client disconnected.") from None
            except CancelledError:
                status, outcome = 499, "disconnected"
                raise
            except Exception:
                raise HTTPException(500, "Inference failed.") from None
            finally:
                if acquired:
                    inference_capacity.release()
                inference_log.info("%s", json.dumps({
                    "event": "outsole_inference",
                    "endpoint": self.path,
                    "status": status,
                    "outcome": outcome,
                    "duration_ms": round((perf_counter() - started) * 1000),
                }))

        return protected


inference = APIRouter(route_class=InferenceRoute)


def get_session() -> ort.InferenceSession:
    global session

    if session is None:
        if not MODEL_PATH.exists():
            raise RuntimeError(f"Outsole ONNX model not found: {MODEL_PATH}")

        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        session = ort.InferenceSession(
            str(MODEL_PATH), sess_options=options, providers=["CPUExecutionProvider"]
        )

    return session


def preprocess_image(image_bytes: bytes) -> np.ndarray:
    image = Image.open(BytesIO(image_bytes))
    image = ImageOps.exif_transpose(image).convert("RGB")
    image.thumbnail((INPUT_SIZE, INPUT_SIZE), Image.Resampling.LANCZOS)

    canvas = Image.new("RGB", (INPUT_SIZE, INPUT_SIZE), (255, 255, 255))
    offset = ((INPUT_SIZE - image.width) // 2, (INPUT_SIZE - image.height) // 2)
    canvas.paste(image, offset)

    array = np.asarray(canvas, dtype=np.float32) / 255.0
    array = np.transpose(array, (2, 0, 1))
    return np.expand_dims(array, axis=0)


def intersection_over_union(a: dict, b: dict) -> float:
    inter_x1 = max(a["x1"], b["x1"])
    inter_y1 = max(a["y1"], b["y1"])
    inter_x2 = min(a["x2"], b["x2"])
    inter_y2 = min(a["y2"], b["y2"])
    inter_width = max(0.0, inter_x2 - inter_x1)
    inter_height = max(0.0, inter_y2 - inter_y1)
    inter_area = inter_width * inter_height
    area_a = max(0.0, a["x2"] - a["x1"]) * max(0.0, a["y2"] - a["y1"])
    area_b = max(0.0, b["x2"] - b["x1"]) * max(0.0, b["y2"] - b["y1"])
    union = area_a + area_b - inter_area

    return inter_area / union if union > 0 else 0.0


def nms(detections: list[dict]) -> list[dict]:
    selected: list[dict] = []

    for detection in sorted(detections, key=lambda item: item["score"], reverse=True):
        overlaps_existing = any(
            intersection_over_union(item, detection) > NMS_IOU_THRESHOLD
            for item in selected
        )

        if not overlaps_existing:
            selected.append(detection)

    return selected


def parse_detections(output: np.ndarray) -> list[dict]:
    output = np.squeeze(output)

    if output.ndim != 2 or output.shape[1] != 6 or output.shape[0] > MAX_DETECTIONS:
        raise RuntimeError(f"Unexpected outsole model output shape: {output.shape}")

    detections: list[dict] = []

    for row in output:
        score = float(row[4])
        class_id = int(round(float(row[5])))

        if not np.isfinite(score) or score < CANDIDATE_CONFIDENCE:
            continue

        class_name = MODEL_CLASSES[class_id] if 0 <= class_id < len(MODEL_CLASSES) else "unknown"
        detections.append(
            {
                "x1": float(row[0]),
                "y1": float(row[1]),
                "x2": float(row[2]),
                "y2": float(row[3]),
                "score": score,
                "className": class_name,
            }
        )

    return nms(detections)


def to_result(detection: Optional[dict]) -> dict:
    if detection is None or detection["score"] < RESULT_CONFIDENCE:
        return {"className": "unknown", "confidence": None}

    return {
        "className": detection["className"],
        "confidence": round(float(detection["score"]), 3),
    }


@lru_cache(maxsize=1)
def model_sha256() -> str:
    with MODEL_PATH.open("rb") as model:
        return file_digest(model, "sha256").hexdigest()


@app.get("/health")
def health() -> dict:
    exists = MODEL_PATH.is_file()
    return {
        "ok": exists,
        "modelExists": exists,
        "modelSha256": model_sha256() if exists else None,
        "inputContract": "rgb-v1",
        "batchInputContract": "rgb-batch-v1",
    }


async def read_bounded(request: Request, limit: int) -> bytearray:
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > limit:
            raise HTTPException(status_code=422, detail="Model input is too large.")
        data.extend(chunk)
    return data


def predict_rgb_views(pixels: bytes | bytearray) -> list[list[float]]:
    results = []
    # The admission limit keeps all views of a request together on the shared CPU.
    model = get_session()
    source = memoryview(pixels)
    for offset in range(0, len(pixels), RGB_BYTES):
        image = source[offset:offset + RGB_BYTES]
        rgb = np.frombuffer(image, dtype=np.uint8).reshape(INPUT_SIZE, INPUT_SIZE, 3)
        tensor = np.ascontiguousarray(rgb.transpose(2, 0, 1)[None], dtype=np.float32)
        tensor /= 255.0
        output = model.run(["output0"], {"images": tensor})[0]
        if output.shape != (1, MAX_DETECTIONS, 6) or not np.isfinite(output).all():
            raise HTTPException(status_code=502, detail="Unexpected outsole model output.")
        results.append(output.reshape(-1).tolist())
    return results


@inference.post("/predict/rgb-v1")
async def predict_rgb(request: Request) -> list[float]:
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(status_code=415, detail="RGB byte input is required.")
    pixels = await read_bounded(request, RGB_BYTES)
    if len(pixels) != RGB_BYTES:
        raise HTTPException(status_code=422, detail="Unexpected RGB input size.")
    return (await run_in_threadpool(predict_rgb_views, pixels))[0]


@inference.post("/predict/rgb-batch-v1")
async def predict_rgb_batch(request: Request) -> list[list[float]]:
    if request.headers.get("content-type") != "application/gzip":
        raise HTTPException(status_code=415, detail="A gzip-compressed RGB batch is required.")

    size = BATCH_SIZE * RGB_BYTES
    packed = await read_bounded(request, size + 65536)
    inflater = zlib.decompressobj(16 + zlib.MAX_WBITS)
    try:
        pixels = inflater.decompress(packed, size + 1)
    except zlib.error as error:
        raise HTTPException(status_code=422, detail="Invalid compressed RGB batch.") from error
    if len(pixels) != size or not inflater.eof or inflater.unused_data:
        raise HTTPException(status_code=422, detail="Unexpected RGB batch size.")
    return await run_in_threadpool(predict_rgb_views, pixels)


def predict_legacy(image_bytes: bytes) -> dict:
    tensor = preprocess_image(image_bytes)
    model = get_session()
    input_name = model.get_inputs()[0].name
    output_name = model.get_outputs()[0].name
    output = model.run([output_name], {input_name: tensor})[0]
    detections = parse_detections(output)
    return to_result(detections[0] if detections else None)


@inference.post("/predict")
async def predict(image: UploadFile = File(...)) -> dict:
    if not image.content_type or not image.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Image file is required.")

    return await run_in_threadpool(predict_legacy, await image.read())


app.include_router(inference)

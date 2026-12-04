import asyncio
import gzip
import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from starlette.requests import Request

import app


def request(body: bytes, content_type="application/gzip") -> Request:
    chunks = iter((body[:len(body) // 2], body[len(body) // 2:]))

    async def receive():
        chunk = next(chunks, None)
        return {"type": "http.request", "body": chunk or b"", "more_body": chunk is not None}

    return Request({"type": "http", "headers": [(b"content-type", content_type.encode())]}, receive)


TEST_AUTH = b"Bearer local-test-inference-token"


async def call_api(path, *, method="POST", authorization=TEST_AUTH, body=b"", read_body=True):
    headers = [(b"content-type", b"application/gzip")]
    if authorization is not None:
        headers.append((b"authorization", authorization))
    scope = {
        "type": "http", "method": method, "path": path,
        "headers": headers, "query_string": b"", "scheme": "http",
    }
    messages = []

    async def receive():
        if not read_body:
            raise AssertionError("Request body read before admission")
        return {"type": "http.request", "body": body}

    async def send(message):
        messages.append(message)

    await app.app(scope, receive, send)
    return messages[0], json.loads(messages[-1]["body"])


class InferenceAdmissionTest(IsolatedAsyncioTestCase):
    async def test_auth_precedes_body_parsing_for_all_three_routes_and_health_stays_public(self):
        with (
            patch.object(app, "inference_token", TEST_AUTH.decode().removeprefix("Bearer ")),
            patch.object(app, "run_in_threadpool", AsyncMock()) as infer,
            self.assertLogs(app.inference_log) as logs,
        ):
            for path in ("/predict", "/predict/rgb-v1", "/predict/rgb-batch-v1"):
                for credential in (None, b"Bearer wrong-secret"):
                    response, _ = await call_api(path, authorization=credential, read_body=False)
                    self.assertEqual(response["status"], 401)
                    self.assertIn((b"www-authenticate", b"Bearer"), response["headers"])
            infer.assert_not_awaited()
        response, health = await call_api("/health", method="GET", authorization=None, read_body=False)
        self.assertEqual(response["status"], 200)
        self.assertEqual(health["batchInputContract"], "rgb-batch-v1")
        self.assertTrue(all('"outcome": "unauthorized"' in line for line in logs.output))
        self.assertNotIn("wrong-secret", str(logs.output))
        self.assertNotIn(TEST_AUTH.decode(), str(logs.output))

    async def test_missing_configuration_fails_closed(self):
        with patch.object(app, "inference_token", None), self.assertLogs(app.inference_log) as logs:
            response, _ = await call_api("/predict/rgb-batch-v1", read_body=False)
        self.assertEqual(response["status"], 503)
        self.assertNotIn((b"retry-after", b"5"), response["headers"])
        self.assertIn('"outcome": "misconfigured"', logs.output[0])

    async def test_other_routes_cannot_queue_while_inference_is_active(self):
        running = asyncio.Event()
        finish = asyncio.Event()
        body = gzip.compress(bytes(app.RGB_BYTES * app.BATCH_SIZE))

        async def infer(*_args):
            running.set()
            await finish.wait()
            return [[1.0]] * app.BATCH_SIZE

        with (
            patch.object(app, "inference_token", TEST_AUTH.decode().removeprefix("Bearer ")),
            patch.object(app, "run_in_threadpool", AsyncMock(side_effect=infer)) as worker,
            self.assertLogs(app.inference_log) as logs,
        ):
            first = asyncio.create_task(call_api("/predict/rgb-batch-v1", body=body))
            try:
                await asyncio.wait_for(running.wait(), timeout=2)
                for path in ("/predict/rgb-batch-v1", "/predict", "/predict/rgb-v1"):
                    response, _ = await call_api(path, read_body=False)
                    self.assertEqual(response["status"], 503)
                    self.assertIn((b"retry-after", b"5"), response["headers"])
                self.assertEqual(worker.await_count, 1)
            finally:
                finish.set()
                response, data = await first
            self.assertEqual(response["status"], 200)
            self.assertEqual(len(data), app.BATCH_SIZE)
            response, _ = await call_api("/predict/rgb-batch-v1", body=b"invalid")
            self.assertEqual(response["status"], 422)
            response, _ = await call_api("/predict/rgb-batch-v1", body=body)
            self.assertEqual(response["status"], 200)
        for outcome in ("busy", "success", "invalid_input"):
            self.assertTrue(any(f'"outcome": "{outcome}"' in line for line in logs.output))
        self.assertTrue(all('"duration_ms":' in line for line in logs.output))


class RgbBatchTest(IsolatedAsyncioTestCase):
    async def test_batch_preserves_rgb_bytes_and_view_order(self):
        pixels = b"".join(bytes([value]) * app.RGB_BYTES for value in (0, 1, 2, 3))
        detections = [[value] for value in range(4)]
        with patch.object(app, "run_in_threadpool", AsyncMock(return_value=detections)) as infer:
            response = await app.predict_rgb_batch(request(gzip.compress(pixels)))
        self.assertEqual(response, detections)
        infer.assert_awaited_once_with(app.predict_rgb_views, pixels)

    async def test_batch_rejects_invalid_or_oversized_input_before_inference(self):
        size = app.RGB_BYTES * app.BATCH_SIZE
        valid = gzip.compress(bytes(size))
        with patch.object(app, "run_in_threadpool", AsyncMock()) as infer:
            for body in (b"invalid", valid[:-1], valid + valid, gzip.compress(bytes(size + 1)), bytes(size + 65537)):
                with self.subTest(body_size=len(body)), self.assertRaises(HTTPException) as caught:
                    await app.predict_rgb_batch(request(body))
                self.assertEqual(caught.exception.status_code, 422)
            infer.assert_not_awaited()

    async def test_legacy_rgb_contract_also_preserves_the_input(self):
        pixels = bytes(app.RGB_BYTES)
        with patch.object(app, "run_in_threadpool", AsyncMock(return_value=[[1.0]])) as infer:
            response = await app.predict_rgb(request(pixels, "application/octet-stream"))
        self.assertEqual(response, [1.0])
        infer.assert_awaited_once_with(app.predict_rgb_views, pixels)

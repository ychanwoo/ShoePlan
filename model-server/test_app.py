import gzip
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

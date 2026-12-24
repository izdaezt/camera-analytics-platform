"""Xác thực token và giới hạn thân request TRƯỚC khi FastAPI đọc multipart."""

import hmac
import json

from .config import MAX_IMAGE_BYTES, MAX_MODEL_BYTES
from .errors import translate

_OVERHEAD = 64 * 1024


class _TooLarge(Exception):
    pass


async def _reply(send, status: int, detail: str) -> None:
    body = json.dumps({"detail": detail}, ensure_ascii=False).encode()
    await send({
        "type": "http.response.start", "status": status,
        "headers": [(b"content-type", b"application/json; charset=utf-8"), (b"content-length", str(len(body)).encode())],
    })
    await send({"type": "http.response.body", "body": body})


class Guard:
    def __init__(self, app, token: str):
        self.app = app
        self.token = token.encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] == "/health":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        locale = "en" if headers.get(b"x-locale") == b"en" else "vi"
        given = headers.get(b"x-ai-token", b"")
        if not self.token or not hmac.compare_digest(given, self.token):
            return await _reply(send, 401, translate("Sai hoặc thiếu mã xác thực nội bộ.", locale))
        upload = scope["path"] == "/models/upload"
        limit = (MAX_MODEL_BYTES if upload else MAX_IMAGE_BYTES) + _OVERHEAD
        message = translate("Model vượt quá 500 MB." if upload else "Ảnh vượt quá 8 MB.", locale)
        length = headers.get(b"content-length", b"")
        if length.isdigit() and int(length) > limit:
            return await _reply(send, 422, message)

        read, started = 0, False

        async def limited():
            nonlocal read
            event = await receive()
            read += len(event.get("body", b""))
            if read > limit:
                raise _TooLarge
            return event

        async def tracked(event):
            nonlocal started
            started = started or event["type"] == "http.response.start"
            await send(event)

        try:
            await self.app(scope, limited, tracked)
        except _TooLarge:
            if not started:
                await _reply(send, 422, message)

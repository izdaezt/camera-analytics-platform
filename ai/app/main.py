import logging
import math
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException

from . import config, decode, device, pipeline
from .errors import ApiError, translate
from .images import decode_image
from .registry import Registry
from .security import Guard
from .sources import Config, Sources
from .streams import Streams

log = logging.getLogger("uvicorn.error")


def locale_of(request: Request) -> str:
    return "en" if request.headers.get("x-locale") == "en" else "vi"


def error(request: Request, status: int, detail: str, **values) -> JSONResponse:
    return JSONResponse({"detail": translate(detail, locale_of(request), **values)}, status_code=status)


class SourceIn(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    url: str = Field(min_length=1, max_length=2048)
    username: str | None = Field("", max_length=256)
    password: str | None = Field("", max_length=256)
    fps: float | None = Field(None, ge=0.5, le=15)
    liveFps: float | None = Field(None, ge=1, le=30)
    detect: bool = True
    paused: bool = False


class AckIn(BaseModel):
    run: str = Field(max_length=64)
    people: int = Field(ge=0)
    vehicles: int = Field(0, ge=0)
    sighting: int = Field(ge=0)


class SourcesIn(BaseModel):
    # Quá MAX_SOURCES thì từng camera thừa báo lỗi riêng; trần này chỉ chặn thân request bất thường.
    sources: list[SourceIn] = Field(max_length=1024)
    # Phần web đã lưu, theo id camera. Thiếu hẳn (web cũ): đọc newPeople/sightings xong là xoá.
    acks: dict[str, AckIn] | None = None


def create_app(registry: Registry | None = None, token: str | None = None, auto_download: bool | None = None) -> FastAPI:
    token = config.AI_TOKEN if token is None else token
    auto_download = config.AUTO_DOWNLOAD if auto_download is None else auto_download
    streams = Streams()
    slots = threading.BoundedSemaphore(config.MAX_PARALLEL)
    sources = Sources(
        lambda: app.state.registry, slots, config.MAX_SOURCES, config.STREAM_FPS, config.MAX_PARALLEL
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        log.info("Suy luận: %s, giải mã video: %s", device.DEVICE, decode.DECODE)
        app.state.registry = registry or Registry(
            config.MODELS_DIR, serverless=config.SERVERLESS, bundled=config.BUNDLED_DIR, overrides=config.MODEL_OVERRIDES,
        )
        if not token:
            log.error("Thiếu AI_TOKEN: mọi request trừ /health sẽ bị từ chối.")
        if auto_download and not app.state.registry.serverless:
            app.state.registry.download_defaults()
        try:
            yield
        finally:
            sources.close()

    app = FastAPI(title="AI Camera inference", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(Guard, token=token)

    @app.exception_handler(ApiError)
    async def _api_error(request: Request, exc: ApiError):
        return error(request, exc.status, exc.detail)

    @app.exception_handler(RequestValidationError)
    async def _invalid(request: Request, exc: RequestValidationError):
        fields = ", ".join(sorted({str(e["loc"][-1]) for e in exc.errors()}))
        return error(request, 422, "Dữ liệu gửi lên thiếu hoặc không hợp lệ: {fields}.", fields=fields)

    @app.exception_handler(HTTPException)
    async def _http(request: Request, exc: HTTPException):
        messages = {404: "Không tìm thấy.", 405: "Phương thức không được hỗ trợ."}
        return error(request, exc.status_code, messages.get(exc.status_code, "Request không hợp lệ."))

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception):
        return error(request, 500, "Lỗi trong dịch vụ AI.")

    @app.get("/health")
    async def health():
        # models: thiết bị thật của từng model đã nạp. degraded: model đang phải chạy CPU vì GPU lỗi (vẫn trả 200).
        degraded = sorted(device.Session.degraded)
        return {
            "status": "degraded" if degraded else "ok", "device": device.DEVICE, "decode": decode.DECODE,
            "models": dict(device.Session.used), "degraded": degraded,
        }

    # Các handler dưới đây khai báo "def" để FastAPI chạy trong threadpool, không chặn event loop.
    @app.get("/models")
    def models(request: Request):
        locale = locale_of(request)
        items = request.app.state.registry.list()
        for item in items:
            # Tên model tải lên là dữ liệu người dùng: chỉ dịch tên model dựng sẵn.
            for field in ("description", "license", "error", *(("name",) if item["builtin"] else ())):
                item[field] = translate(item[field], locale)
        return {"models": items}

    @app.post("/models/upload")
    def upload(request: Request, file: UploadFile = File(...), task: str = Form(...), name: str = Form(...)):
        return {"id": request.app.state.registry.upload(file.file, file.filename or "", task, name)}

    @app.post("/models/{model_id}/download", status_code=202)
    def download(request: Request, model_id: str):
        request.app.state.registry.download(model_id)
        return {"ok": True}

    @app.post("/models/{model_id}/activate")
    def activate(request: Request, model_id: str):
        request.app.state.registry.activate(model_id)
        return {"ok": True}

    @app.delete("/models/{model_id}")
    def delete(request: Request, model_id: str):
        request.app.state.registry.delete(model_id)
        return {"ok": True}

    @app.put("/sources")
    def put_sources(request: Request, body: SourcesIn):
        if len({s.id for s in body.sources}) != len(body.sources):
            raise ApiError(422, "Danh sách camera bị trùng mã.")
        acks = None if body.acks is None else {k: v.model_dump() for k, v in body.acks.items()}
        wanted = [
            Config(s.id, s.url, s.username or "", s.password or "", s.fps, s.liveFps, s.detect and not s.paused, s.paused)
            for s in body.sources
        ]
        states = sources.sync(wanted, acks)
        for state in states:
            state["error"] = translate(state["error"], locale_of(request))
        return {"sources": states}

    @app.get("/sources/stream")
    async def stream(ids: str = Query(min_length=1, max_length=4096)):
        return StreamingResponse(
            sources.stream(ids.split(",")[:64]), media_type="application/octet-stream", headers={"Cache-Control": "no-store"}
        )

    @app.get("/sources/{source_id}/frame")
    def frame(source_id: str):
        source = sources.get(source_id)
        latest = source.latest() if source else None
        if not latest:
            raise ApiError(404, "Chưa có hình từ camera.")
        data, boxes, count = latest
        headers = {"X-Boxes": boxes, "X-Count": str(count), "Cache-Control": "no-store"}
        return Response(data, media_type="image/jpeg", headers=headers)

    @app.post("/analyze")
    def analyze(
        request: Request,
        image: UploadFile = File(...),
        features: str = Form(...),
        stream_id: str = Form(...),
        line: str | None = Form(None),
        liveness: str | None = Form(None),  # "1": chấm người thật cho từng mặt
    ):
        started = time.perf_counter()
        wanted = {f.strip() for f in features.split(",") if f.strip()}
        if not wanted or not wanted <= set(pipeline.FEATURES):
            raise ApiError(422, "features chỉ gồm face, plate, crowd.")
        if not 1 <= len(stream_id) <= 128:
            raise ApiError(422, "stream_id phải dài 1 đến 128 ký tự.")
        position = None
        if line not in (None, ""):
            try:
                position = float(line)
            except ValueError:
                position = math.nan
            if not 0 <= position <= 1:
                raise ApiError(422, "line phải là số trong khoảng 0 đến 1.")
        data = image.file.read(config.MAX_IMAGE_BYTES + 1)
        reg: Registry = request.app.state.registry

        result = {"width": 0, "height": 0, "faces": [], "plates": [], "persons": None, "unavailable": []}
        with slots:
            img = decode_image(data)
            result["height"], result["width"] = img.shape[:2]
            if "face" in wanted:
                det, emb = reg.engine("face_detect"), reg.engine("face_embed")
                if det and emb:
                    scored = liveness == "1"
                    fas = reg.engine("face_liveness") if scored else None
                    result["faces"] = pipeline.faces(
                        img, det[1], emb[1], emb[0], scored, fas[1] if fas else None, reg.threshold(emb[0])
                    )
                else:
                    result["unavailable"].append("face")
            if "plate" in wanted:
                det, ocr = reg.engine("plate_detect"), reg.engine("plate_ocr")
                if det and ocr:
                    result["plates"] = pipeline.plates(img, det[1], ocr[1])
                else:
                    result["unavailable"].append("plate")
            if "crowd" in wanted:
                det = reg.engine("person_detect")
                if det:
                    boxes, scores = pipeline.persons(img, det[1])
                    found = [tuple(b) for b in boxes]
                    ids, entered, left, new = streams.update(
                        stream_id, found, position, describe=pipeline.describer(img, found, reg)
                    )
                    result["persons"] = {
                        "count": len(boxes),
                        "boxes": [{"box": b, "score": s, "trackId": i} for b, s, i in zip(boxes, scores, ids)],
                        "in": entered, "out": left, "newPeople": new,
                    }
                else:
                    result["unavailable"].append("crowd")
        result["tookMs"] = round((time.perf_counter() - started) * 1000, 1)
        return result

    return app


app = create_app()

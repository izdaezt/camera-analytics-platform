import logging
import math
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from . import config, pipeline
from .errors import ApiError
from .images import decode_image
from .registry import Registry
from .security import Guard
from .streams import Streams

log = logging.getLogger("uvicorn.error")


def error(status: int, detail: str) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status)


def create_app(registry: Registry | None = None, token: str | None = None, auto_download: bool | None = None) -> FastAPI:
    token = config.AI_TOKEN if token is None else token
    auto_download = config.AUTO_DOWNLOAD if auto_download is None else auto_download
    streams = Streams()
    slots = threading.BoundedSemaphore(config.MAX_PARALLEL)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.registry = registry or Registry(config.MODELS_DIR)
        if not token:
            log.error("Thiếu AI_TOKEN: mọi request trừ /health sẽ bị từ chối.")
        if auto_download:
            app.state.registry.download_defaults()
        yield

    app = FastAPI(title="AI Camera inference", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(Guard, token=token)

    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return error(exc.status, exc.detail)

    @app.exception_handler(RequestValidationError)
    async def _invalid(_: Request, exc: RequestValidationError):
        fields = ", ".join(sorted({str(e["loc"][-1]) for e in exc.errors()}))
        return error(422, f"Dữ liệu gửi lên thiếu hoặc không hợp lệ: {fields}.")

    @app.exception_handler(HTTPException)
    async def _http(_: Request, exc: HTTPException):
        messages = {404: "Không tìm thấy.", 405: "Phương thức không được hỗ trợ."}
        return error(exc.status_code, messages.get(exc.status_code, "Request không hợp lệ."))

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception):
        return error(500, "Lỗi trong dịch vụ AI.")

    @app.get("/health")
    async def health():
        return {"status": "ok"}

    # Các handler dưới đây khai báo "def" để FastAPI chạy trong threadpool, không chặn event loop.
    @app.get("/models")
    def models(request: Request):
        return {"models": request.app.state.registry.list()}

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

    @app.post("/analyze")
    def analyze(
        request: Request,
        image: UploadFile = File(...),
        features: str = Form(...),
        stream_id: str = Form(...),
        line: str | None = Form(None),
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
                    result["faces"] = pipeline.faces(img, det[1], emb[1], emb[0])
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
                    ids, entered, left = streams.update(stream_id, [tuple(b) for b in boxes], position)
                    result["persons"] = {
                        "count": len(boxes),
                        "boxes": [{"box": b, "score": s, "trackId": i} for b, s, i in zip(boxes, scores, ids)],
                        "in": entered, "out": left,
                    }
                else:
                    result["unavailable"].append("crowd")
        result["tookMs"] = round((time.perf_counter() - started) * 1000, 1)
        return result

    return app


app = create_app()

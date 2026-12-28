"""Quản lý model trong MODELS_DIR: tải, chọn đang dùng, tải lên, xoá, nạp engine."""

import hashlib
import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
import zipfile
from pathlib import Path
from typing import BinaryIO

from . import device, engines
from .catalog import BUILTIN, BUILTIN_ONLY, HIDDEN_TASKS, TASKS, UPLOADED_THRESHOLD, Part, Spec, filename as part_name
from .config import MAX_MODEL_BYTES
from .errors import READONLY, ApiError

log = logging.getLogger("uvicorn.error")

_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


def _write_json(path: Path, data) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def _read_json(path: Path, fallback):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, type(fallback)) else fallback
    except (OSError, ValueError):
        return fallback


def _copy_checked(source: BinaryIO, out: Path, limit: int, progress=None) -> tuple[int, str]:
    """Chép theo khúc, dừng ngay khi quá cỡ công bố. Trả (số byte, sha256)."""
    digest, got = hashlib.sha256(), 0
    with out.open("wb") as target:
        while chunk := source.read(256 * 1024):
            got += len(chunk)
            if got > limit:
                raise ValueError("size")
            digest.update(chunk)
            target.write(chunk)
            if progress:
                progress(got)
    return got, digest.hexdigest()


def extract_member(archive: Path, part: Part, out: Path) -> tuple[int, str]:
    """Chỉ đọc đúng tệp tên part.member; đường dẫn ghi ra do ta đặt, không lấy từ zip."""
    try:
        with zipfile.ZipFile(archive) as bundle:
            found = [i for i in bundle.infolist() if i.filename.rsplit("/", 1)[-1] == part.member]
            if len(found) != 1 or found[0].file_size != part.size:
                raise ValueError("member")
            with bundle.open(found[0]) as source:
                return _copy_checked(source, out, part.size)
    except zipfile.BadZipFile as exc:
        raise ValueError("zip") from exc


def clean_name(name: str) -> str:
    return "".join(c for c in name if c.isprintable()).strip()[:80]


class Registry:
    def __init__(
        self, root: Path, specs: tuple[Spec, ...] = BUILTIN, *,
        serverless: bool = False, bundled: Path | None = None, overrides: dict[str, str] | None = None,
    ):
        self.root = root
        self.serverless = serverless
        self.fetch_lock = threading.Lock()
        root.mkdir(parents=True, exist_ok=True)
        # OpenCV nhận dạng định dạng theo đuôi tệp, nên tệp tạm vẫn là .onnx nhưng nằm ở thư mục riêng.
        self.upload_dir = root / ".upload"
        self.upload_dir.mkdir(exist_ok=True)
        for leftover in [*root.glob("*.part"), *root.glob("*.tmp"), *self.upload_dir.iterdir()]:
            leftover.unlink(missing_ok=True)
        self.specs = {s.id: s for s in specs}
        self.lock = threading.RLock()
        self.load_lock = threading.Lock()
        self.custom: dict = {
            k: v for k, v in _read_json(root / "custom.json", {}).items()
            if _ID.match(k) and v.get("task") in TASKS
        }
        self.selected: dict = _read_json(root / "active.json", {})
        self.progress: dict[str, float] = {}  # chỉ chứa model đang tải
        self.errors: dict[str, str] = {}
        self.cache: dict[str, object] = {}
        if serverless:
            # Đĩa /tmp có thể còn từ lần trước, nhưng lựa chọn chỉ đến từ biến môi trường.
            self.custom, self.selected = {}, {}
            for task, model_id in (overrides or {}).items():
                if model_id in self.specs and self.specs[model_id].task == task:
                    self.selected[task] = model_id
                else:
                    log.error("MODEL_%s=%s không phải model dựng sẵn của tác vụ này, dùng mặc định.", task.upper(), model_id)
            for model_id in self.specs:
                for target in self.files(model_id):
                    source = bundled / target.name if bundled else None
                    if source and source.is_file() and not target.exists():
                        target.unlink(missing_ok=True)  # liên kết hỏng
                        target.symlink_to(source)

    def _require_writable(self) -> None:
        if self.serverless:
            raise ApiError(409, READONLY)

    def _fetch_if_missing(self, model_id: str) -> None:
        """Serverless: model không kèm trong gói thì tải vào /tmp ở lần dùng đầu."""
        with self.fetch_lock:
            if not self.installed(model_id):
                with self.lock:
                    self.progress[model_id] = 0.0
                    self.errors.pop(model_id, None)
                self._download(self.specs[model_id])

    # ---- truy vấn ----
    def path(self, model_id: str) -> Path:
        return self.root / f"{model_id}.onnx"

    def files(self, model_id: str) -> list[Path]:
        spec = self.specs.get(model_id)
        return [self.root / part_name(model_id, i) for i in range(len(spec.parts) if spec else 1)]

    def installed(self, model_id: str) -> bool:
        spec = self.specs.get(model_id)
        try:
            sizes = [path.stat().st_size for path in self.files(model_id)]
        except OSError:
            return False
        return spec is None or sizes == [part.size for part in spec.parts]

    def threshold(self, model_id: str) -> float | None:
        """Ngưỡng cosine của model nhúng mặt; model khác thì None."""
        if self.task_of(model_id) != "face_embed":
            return None
        spec = self.specs.get(model_id)
        return spec.threshold if spec and spec.threshold else UPLOADED_THRESHOLD

    def task_of(self, model_id: str) -> str:
        if model_id in self.specs:
            return self.specs[model_id].task
        if model_id in self.custom:
            return self.custom[model_id]["task"]
        raise ApiError(404, "Không tìm thấy model.")

    def active_id(self, task: str) -> str | None:
        chosen = self.selected.get(task)
        if chosen in self.specs or chosen in self.custom:
            return chosen
        # Có GPU thì mặc định đếm người, xe bằng model lớn hơn (ban đêm bắt được nhiều hơn).
        if task == "person_detect" and self._prefers_large() and self.installed("yolox-s"):
            return "yolox-s"
        return next((s.id for s in self.specs.values() if s.task == task and s.default), None)

    def _prefers_large(self) -> bool:
        return device.DEVICE != "cpu" and not self.serverless and "yolox-s" in self.specs

    def list(self) -> list[dict]:
        with self.lock:
            out = []
            entries = [(s.id, s.task, s.name, s.description, s.license, sum(p.size for p in s.parts), True) for s in self.specs.values() if s.task not in HIDDEN_TASKS]
            entries += [
                (k, v["task"], v["name"], "Model tải lên.", "Do người tải lên chịu trách nhiệm", v["size"], False)
                for k, v in self.custom.items()
            ]
            for model_id, task, name, desc, lic, size, builtin in entries:
                installed = self.installed(model_id)
                downloading = model_id in self.progress
                out.append({
                    "id": model_id, "task": task, "name": name, "description": desc, "license": lic,
                    "sizeBytes": size, "installed": installed,
                    "active": installed and self.active_id(task) == model_id,
                    "builtin": builtin, "downloading": downloading, "threshold": self.threshold(model_id),
                    "progress": round(self.progress[model_id], 3) if downloading else (1.0 if installed else 0.0),
                    "error": self.errors.get(model_id), "locked": self.serverless,
                })
            return out

    # ---- tải về ----
    def download(self, model_id: str) -> None:
        self._require_writable()
        with self.lock:
            self.task_of(model_id)
            if self.installed(model_id) or model_id in self.progress:
                return
            spec = self.specs.get(model_id)
            if spec is None:
                raise ApiError(409, "Model tải lên không có nguồn để tải lại.")
            self.progress[model_id] = 0.0
            self.errors.pop(model_id, None)
        threading.Thread(target=self._download, args=(spec,), daemon=True).start()

    def download_defaults(self) -> None:
        for spec in self.specs.values():
            if spec.default or (spec.id == "yolox-s" and self._prefers_large()):
                self.download(spec.id)

    def _download(self, spec: Spec, attempts: int = 3) -> None:
        part = self.root / f"{spec.id}.part"
        unpacked = self.root / f"{spec.id}.x.part"
        total = sum(p.archive_size or p.size for p in spec.parts)
        error = "Tải model thất bại."
        done = 0

        def report(got: int) -> None:
            with self.lock:
                self.progress[spec.id] = min((done + got) / total, 0.999)

        for attempt in range(attempts):
            try:
                done = 0
                for target, source in zip(self.files(spec.id), spec.parts):
                    limit = source.archive_size or source.size
                    req = urllib.request.Request(source.url, headers={"User-Agent": "ai-camera-model-downloader"})
                    with urllib.request.urlopen(req, timeout=60) as res:
                        got, digest = _copy_checked(res, part, limit, report)
                    if got != limit:
                        raise ValueError("size")
                    ready = part
                    if source.member:
                        got, digest = extract_member(part, source, unpacked)
                        part.unlink()
                        ready = unpacked
                    if got != source.size or digest != source.sha256:
                        raise ValueError("checksum")
                    os.replace(ready, target)
                    done += limit
                with self.lock:
                    self.progress.pop(spec.id, None)
                    self.errors.pop(spec.id, None)
                log.info("Đã tải model %s", spec.id)
                return
            except ValueError:
                error = "Tệp tải về sai dung lượng hoặc sai mã kiểm tra."
            except OSError as exc:
                error = "Không tải được model, kiểm tra kết nối mạng."
                log.warning("Tải %s lỗi lần %d: %s", spec.id, attempt + 1, exc)
            except Exception:
                log.exception("Tải %s lỗi", spec.id)
            part.unlink(missing_ok=True)
            unpacked.unlink(missing_ok=True)
            if attempt < attempts - 1:
                time.sleep(2**attempt * 2)
        with self.lock:
            self.progress.pop(spec.id, None)
            self.errors[spec.id] = error

    # ---- chọn / xoá / tải lên ----
    def activate(self, model_id: str) -> None:
        self._require_writable()
        with self.lock:
            task = self.task_of(model_id)
            if not self.installed(model_id):
                raise ApiError(409, "Model chưa được cài, hãy tải về trước.")
        self.engine_for(model_id)  # nạp thử trước khi đổi
        with self.lock:
            if not self.installed(model_id):
                raise ApiError(409, "Model chưa được cài, hãy tải về trước.")
            self.selected[task] = model_id
            _write_json(self.root / "active.json", self.selected)
            # Model nhúng cũ có thể nặng vài trăm MB: bỏ khỏi RAM.
            if task == "face_embed":
                for other in [k for k in self.cache if k != model_id and self.task_of(k) == task]:
                    del self.cache[other]

    def delete(self, model_id: str) -> None:
        self._require_writable()
        with self.lock:
            task = self.task_of(model_id)
            if model_id in self.progress:
                raise ApiError(409, "Model đang được tải, không thể xoá.")
            if self.installed(model_id) and self.active_id(task) == model_id:
                raise ApiError(409, "Model đang được sử dụng, hãy chọn model khác trước khi xoá.")
            for path in self.files(model_id):
                path.unlink(missing_ok=True)
            self.cache.pop(model_id, None)
            self.errors.pop(model_id, None)
            if model_id in self.custom:
                del self.custom[model_id]
                _write_json(self.root / "custom.json", self.custom)
                if self.selected.get(task) == model_id:
                    del self.selected[task]
                    _write_json(self.root / "active.json", self.selected)

    def upload(self, stream: BinaryIO, filename: str, task: str, name: str) -> str:
        self._require_writable()
        if task not in TASKS:
            raise ApiError(422, "Tác vụ không hợp lệ.")
        if task in BUILTIN_ONLY:
            raise ApiError(422, "Tác vụ này chỉ dùng model có sẵn.")
        name = clean_name(name)
        if not name:
            raise ApiError(422, "Hãy nhập tên model.")
        if not filename.lower().endswith(".onnx"):
            raise ApiError(422, "Chỉ nhận tệp .onnx.")
        model_id = f"custom-{uuid.uuid4().hex[:12]}"  # không dùng tên tệp của người dùng
        tmp = self.upload_dir / f"{model_id}.onnx"
        try:
            size = 0
            with tmp.open("wb") as out:
                while chunk := stream.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_MODEL_BYTES:
                        raise ApiError(422, "Model vượt quá 500 MB.")
                    out.write(chunk)
            if not size:
                raise ApiError(422, "Tệp rỗng.")
            self._validate(task, tmp)
            with self.lock:
                os.replace(tmp, self.path(model_id))
                self.custom[model_id] = {"task": task, "name": name, "size": size}
                _write_json(self.root / "custom.json", self.custom)
        finally:
            tmp.unlink(missing_ok=True)
        return model_id

    def _validate(self, task: str, path: Path) -> None:
        try:
            res = subprocess.run(
                [sys.executable, "-m", "app.validate", task, str(path.resolve())],
                cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True, timeout=120,
            )
        except subprocess.TimeoutExpired:
            raise ApiError(422, "Kiểm tra model quá thời gian cho phép.")
        if res.returncode == 2 and res.stdout.strip():
            raise ApiError(422, res.stdout.strip().splitlines()[-1])
        if res.returncode != 0:
            log.warning("validate thoát mã %s: %s", res.returncode, res.stderr[-500:])
            raise ApiError(422, "Model không hợp lệ hoặc quá nặng để chạy.")

    # ---- engine ----
    def engine_for(self, model_id: str):
        with self.load_lock:
            engine = self.cache.get(model_id)
            if engine is None:
                try:
                    task, spec, path = self.task_of(model_id), self.specs.get(model_id), str(self.path(model_id))
                    if spec and spec.arcface:
                        engine = engines.ArcFaceEmbedder(path, spec.arcface)
                    else:
                        engine = engines.FACTORIES[task](path)
                except ApiError:
                    raise
                except Exception:
                    log.exception("Không nạp được model %s", model_id)
                    raise ApiError(409, "Không nạp được model, tệp có thể bị hỏng.")
                self.cache[model_id] = engine
            return engine

    def engine(self, task: str):
        """(model_id, engine) đang dùng, hoặc None nếu chưa cài hay nạp lỗi."""
        if self.serverless and (wanted := self.active_id(task)):
            self._fetch_if_missing(wanted)
        with self.lock:
            model_id = self.active_id(task)
            if not model_id or not self.installed(model_id):
                return None
        try:
            return model_id, self.engine_for(model_id)
        except ApiError:
            return None

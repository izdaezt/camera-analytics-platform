import os
from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="session")
def fixtures():
    return FIXTURES


@pytest.fixture(scope="session")
def real_models_dir():
    """Thư mục đã tải đủ model mặc định (ví dụ /models trong container). Không có thì bỏ qua test tích hợp."""
    path = Path(os.environ.get("TEST_MODELS_DIR", "/models"))
    if not list(path.glob("*.onnx")):
        pytest.skip("Chưa có model, đặt TEST_MODELS_DIR")
    return path

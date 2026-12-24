FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    MODELS_DIR=/models OMP_NUM_THREADS=4 ORT_DISABLE_TELEMETRY=1

WORKDIR /srv
COPY requirements.txt requirements-docker.txt ./
RUN pip install -r requirements-docker.txt
COPY app ./app

# Volume mới sẽ thừa hưởng chủ sở hữu của thư mục này, nên user thường ghi được.
RUN useradd --system --uid 10001 --no-create-home app && mkdir -p /models && chown app:app /models
USER app
VOLUME ["/models"]
EXPOSE 8000
# Một worker: trạng thái bám đối tượng và tiến trình tải model nằm trong bộ nhớ.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]

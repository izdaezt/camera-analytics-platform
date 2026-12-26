#!/bin/sh
# macOS Apple Silicon: chạy dịch vụ AI ngoài Docker để dùng GPU. Cách dùng: scripts/gpu.sh start|stop|status|logs
# Quay về bản Docker CPU: scripts/gpu.sh stop && docker compose up -d --wait
set -eu
cd "$(dirname "$0")/.."
ROOT=$PWD
RUN="$ROOT/ai/.run"
PY="$ROOT/ai/.venv/bin/python"

# Đọc một biến: môi trường trước, rồi .env (không source: giá trị không bị shell diễn giải).
setting() {
  eval "value=\${$1:-}"
  [ -n "$value" ] || value=$(sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")
  printf '%s' "${value:-${2:-}}"
}

[ -f .env ] || { echo "Thiếu .env (xem .env.example)"; exit 1; }
AI_PORT=$(setting AI_PORT 8010)
RTSP_PORT=$(setting RTSP_PORT 8554)
export AI_PORT RTSP_PORT
compose() { docker compose -f docker-compose.yml -f docker-compose.mac-gpu.yml "$@"; }

# Chỉ nhận tiến trình uvicorn của đúng thư mục này: số pid có thể đã cấp cho tiến trình khác.
running() {
  [ -f "$RUN/ai.pid" ] || return 1
  pid=$(cat "$RUN/ai.pid")
  ps -ww -p "$pid" -o command= 2>/dev/null | grep -F -- "--app-dir $ROOT/ai" >/dev/null
}

stop_ai() {
  if running; then
    kill "$pid"
    for _ in 1 2 3 4 5 6 7 8 9 10; do running || break; sleep 1; done
    running && kill -9 "$pid"
  fi
  rm -f "$RUN/ai.pid"
}

start() {
  [ "$(uname -sm)" = "Darwin arm64" ] || { echo "Chỉ dành cho Mac Apple Silicon; máy Linux NVIDIA xem docs/DEPLOY.md"; exit 1; }
  token=$(setting AI_TOKEN)
  [ -n "$token" ] || { echo "Thiếu AI_TOKEN trong .env"; exit 1; }
  if [ ! -x "$PY" ]; then
    command -v python3.12 >/dev/null || { echo "Cần python3.12 (chưa có trên máy)"; exit 1; }
    python3.12 -m venv ai/.venv
  fi
  "$PY" -m pip install -q --disable-pip-version-check -r ai/requirements-mac.txt
  mkdir -p "$RUN" ai/.models
  # Lần đầu: mang theo model và lựa chọn model đang dùng của bản Docker (đặc trưng khuôn mặt gắn với model).
  if [ -z "$(ls -A ai/.models)" ] && [ -n "$(docker compose ps -aq ai)" ]; then
    echo "Chép model từ bản Docker..."
    docker compose cp ai:/models/. ai/.models
  fi
  stop_ai
  if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$AI_PORT/health"; then
    echo "Cổng $AI_PORT đang bị tiến trình khác dùng: đặt AI_PORT trong .env"; exit 1
  fi
  AI_TOKEN="$token" MODELS_DIR="$ROOT/ai/.models" PYTHONDONTWRITEBYTECODE=1 \
    AUTO_DOWNLOAD=$(setting AI_AUTO_DOWNLOAD true) \
    MAX_SOURCES=$(setting MAX_SOURCES 8) STREAM_FPS=$(setting STREAM_FPS 5) AI_MAX_PARALLEL=$(setting AI_MAX_PARALLEL 3) \
    AI_DEVICE=$(setting AI_DEVICE auto) AI_DECODE=$(setting AI_DECODE auto) RTSP_TRANSPORT=$(setting RTSP_TRANSPORT auto) \
    AI_HOST_ALIASES="rtsp-demo:8554=127.0.0.1:$RTSP_PORT,$(setting AI_HOST_ALIASES)" \
    OMP_NUM_THREADS=4 ORT_DISABLE_TELEMETRY=1 \
    nohup "$PY" -m uvicorn app.main:app --app-dir "$ROOT/ai" --host 127.0.0.1 --port "$AI_PORT" --workers 1 \
    >"$RUN/ai.log" 2>&1 </dev/null &
  echo $! >"$RUN/ai.pid"
  # kill -0: ngay sau khi tạo, tiến trình có thể chưa kịp đổi thành uvicorn.
  for _ in $(seq 1 60); do
    kill -0 "$(cat "$RUN/ai.pid")" 2>/dev/null || break
    curl -sf --max-time 2 "http://127.0.0.1:$AI_PORT/health" >/dev/null && break
    sleep 1
  done
  curl -sf --max-time 2 "http://127.0.0.1:$AI_PORT/health" >/dev/null || { tail -n 30 "$RUN/ai.log"; stop_ai; echo "Dịch vụ AI không khởi động được"; exit 1; }
  compose up -d --build --wait
  # Bản AI trong Docker (nếu còn chạy từ trước) không còn ai gọi: dừng để khỏi đọc camera hai lần.
  docker compose stop ai
  status
}

status() {
  if running; then
    printf 'AI trên máy (pid %s): ' "$pid"
    curl -s --max-time 2 "http://127.0.0.1:$AI_PORT/health" || printf 'không trả lời'
    echo
    echo "Web: http://localhost:$(setting WEB_PORT 3100)"
  else
    echo "Dịch vụ AI trên máy đang dừng."
  fi
}

case "${1:-}" in
  start) start ;;
  stop) stop_ai; compose stop ;;
  status) status ;;
  logs) tail -n 100 -f "$RUN/ai.log" ;;
  *) echo "Cách dùng: scripts/gpu.sh start|stop|status|logs"; exit 2 ;;
esac

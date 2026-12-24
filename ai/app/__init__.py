import os

# Bản chính thức của ONNX Runtime bật gửi telemetry về Microsoft theo mặc định (kể cả Linux).
# Hệ thống camera không được gửi dữ liệu ra ngoài: phải tắt trước khi import onnxruntime.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"

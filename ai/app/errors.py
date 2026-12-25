# Thông báo viết bằng tiếng Việt; web gửi X-Locale: en thì tra bản tiếng Anh theo chính câu đó.
READONLY = "Dịch vụ AI đang chạy serverless nên không giữ được thay đổi. Đổi model bằng biến môi trường MODEL_..."

EN = {
    READONLY: "The AI service runs serverless and cannot keep changes. Change models with the MODEL_... environment variables.",
    "Sai hoặc thiếu mã xác thực nội bộ.": "Missing or wrong internal token.",
    "Model vượt quá 500 MB.": "The model is larger than 500 MB.",
    "Ảnh vượt quá 8 MB.": "The image is larger than 8 MB.",
    "Ảnh có kích thước điểm ảnh quá lớn.": "The image has too many pixels.",
    "Tệp không phải ảnh JPEG, PNG hoặc WebP hợp lệ.": "The file is not a valid JPEG, PNG or WebP image.",
    "Ảnh quá nhỏ.": "The image is too small.",
    "Không đọc được ảnh, tệp có thể bị hỏng.": "Could not read the image, the file may be damaged.",
    "Dữ liệu gửi lên thiếu hoặc không hợp lệ: {fields}.": "Missing or invalid request data: {fields}.",
    "Không tìm thấy.": "Not found.",
    "Phương thức không được hỗ trợ.": "Method not allowed.",
    "Request không hợp lệ.": "Invalid request.",
    "Lỗi trong dịch vụ AI.": "Error in the AI service.",
    "features chỉ gồm face, plate, crowd.": "features can only contain face, plate, crowd.",
    "stream_id phải dài 1 đến 128 ký tự.": "stream_id must be 1 to 128 characters.",
    "line phải là số trong khoảng 0 đến 1.": "line must be a number between 0 and 1.",
    "Không tìm thấy model.": "Model not found.",
    "Model tải lên không có nguồn để tải lại.": "An uploaded model has no source to download again.",
    "Model chưa được cài, hãy tải về trước.": "The model is not installed, download it first.",
    "Model đang được tải, không thể xoá.": "The model is downloading and cannot be deleted.",
    "Model đang được sử dụng, hãy chọn model khác trước khi xoá.": "The model is in use, choose another one before deleting it.",
    "Tác vụ không hợp lệ.": "Invalid task.",
    "Hãy nhập tên model.": "Enter a model name.",
    "Tác vụ này chỉ dùng model có sẵn.": "This task only accepts built-in models.",
    "Chỉ nhận tệp .onnx.": "Only .onnx files are accepted.",
    "Tệp rỗng.": "The file is empty.",
    "Kiểm tra model quá thời gian cho phép.": "Checking the model took too long.",
    "Model không hợp lệ hoặc quá nặng để chạy.": "The model is invalid or too heavy to run.",
    "Không nạp được model, tệp có thể bị hỏng.": "Could not load the model, the file may be damaged.",
    "Tải model thất bại.": "Model download failed.",
    "Tệp tải về sai dung lượng hoặc sai mã kiểm tra.": "The downloaded file has the wrong size or checksum.",
    "Không tải được model, kiểm tra kết nối mạng.": "Could not download the model, check the network connection.",
    # app/sources.py
    "Không kết nối được camera, đang thử lại.": "Cannot connect to the camera, retrying.",
    "Địa chỉ camera phải là rtsp:// hoặc rtsps://.": "The camera address must be rtsp:// or rtsps://.",
    "Đã đạt giới hạn số camera RTSP của dịch vụ AI.": "The AI service has reached its RTSP camera limit.",
    "Chưa có model đếm người.": "No person detection model yet.",
    "Không xử lý được hình từ camera.": "Could not process the camera picture.",
    "Danh sách camera bị trùng mã.": "The camera list has duplicate ids.",
    "Chưa có hình từ camera.": "No picture from the camera yet.",
    "Nhận lại người vừa bị che để không đếm trùng. Chỉ so ngoại hình trong một camera.": "Re-identifies briefly hidden people to avoid double counting. Compares appearance within one camera only.",
    # app/validate.py
    "Model dùng dữ liệu ngoài tệp, không được chấp nhận. Hãy gộp thành một tệp .onnx.": "The model uses external data and is not accepted. Merge it into a single .onnx file.",
    "Tệp không phải model ONNX hợp lệ.": "The file is not a valid ONNX model.",
    "Không nạp được model ONNX.": "Could not load the ONNX model.",
    "Model phải có đúng một đầu vào.": "The model must have exactly one input.",
    "Model phát hiện mặt phải theo định dạng YuNet (cls/obj/bbox/kps ở 3 tỉ lệ).": "A face detector must use the YuNet format (cls/obj/bbox/kps at 3 scales).",
    "Model nhúng mặt phải có đầu vào float [1,3,112,112].": "A face embedding model must take a float [1,3,112,112] input.",
    "Đầu ra phải là vector [1,N].": "The output must be a [1,N] vector.",
    "Model đếm người phải là YOLOX với đầu vào float [1,3,H,W] cố định, H và W chia hết cho 32.": "A person detector must be YOLOX with a fixed float [1,3,H,W] input, H and W divisible by 32.",
    "Đầu ra phải theo định dạng YOLOX [1, N, 5 + số lớp].": "The output must use the YOLOX format [1, N, 5 + classes].",
    "Model phát hiện biển số phải có đầu vào float [1,3,H,W] cố định.": "A plate detector must take a fixed float [1,3,H,W] input.",
    "Đầu ra không đúng định dạng LPD-YuNet.": "The output is not in LPD-YuNet format.",
    "Model phát hiện biển số phải là YOLO end2end (đầu ra [N,7]) hoặc LPD-YuNet.": "A plate detector must be end2end YOLO (output [N,7]) or LPD-YuNet.",
    "Model đọc biển số phải theo định dạng fast-plate-ocr: đầu vào uint8 [N,H,W,1|3].": "A plate OCR model must use the fast-plate-ocr format: uint8 [N,H,W,1|3] input.",
    "Đầu ra phải gồm 37 lớp ký tự (0-9, A-Z, _) cho mỗi ô.": "The output must have 37 character classes (0-9, A-Z, _) per slot.",
    "Chạy thử model thất bại: dạng vào/ra không đúng với tác vụ.": "Trial run failed: the input/output shape does not match the task.",
    # mô tả model dựng sẵn (app/catalog.py)
    "Phát hiện khuôn mặt, nhỏ và nhanh.": "Face detection, small and fast.",
    "Tệp nhỏ hơn, nhưng trên CPU ARM chạy chậm hơn bản thường.": "Smaller file, but slower than the regular one on ARM CPUs.",
    "Vector khuôn mặt 128 chiều, so khớp cosine.": "128-dimension face vector, cosine matching.",
    "Tệp nhỏ hơn nhưng trên CPU ARM chậm hơn. Đổi sang model này phải tạo lại đặc trưng khuôn mặt.": "Smaller file but slower on ARM CPUs. Switching to it requires regenerating face features.",
    "Chính xác nhất trong các model đã đo, chậm và tốn RAM hơn SFace.": "The most accurate model measured; slower and uses more RAM than SFace.",
    "Gần bằng AdaFace, nhẹ và nhanh hơn. Tải về tệp nén 289 MB rồi lấy ra model.": "Close to AdaFace, lighter and faster. Downloads a 289 MB archive and extracts the model.",
    "Chỉ phi thương mại, dùng thương mại phải mua giấy phép (Michigan State University)": "Non-commercial only; commercial use requires a paid license (Michigan State University)",
    "Chỉ phi thương mại, dùng thương mại phải mua giấy phép (InsightFace)": "Non-commercial only; commercial use requires a paid license (InsightFace)",
    "Phát hiện người 416px, nhanh.": "416px person detection, fast.",
    "Phát hiện người 640px, chính xác hơn, chậm hơn.": "640px person detection, more accurate and slower.",
    "Phát hiện biển số (open-image-models).": "Plate detection (open-image-models).",
    "Chính xác hơn với biển nhỏ, chậm hơn nhiều.": "More accurate on small plates, much slower.",
    "Giấy phép thoáng. Huấn luyện trên biển số Trung Quốc nên có thể bỏ sót biển Việt Nam.": "Permissive license. Trained on Chinese plates, so it may miss Vietnamese ones.",
    "Đọc biển số một và hai dòng (fast-plate-ocr).": "Reads one-line and two-line plates (fast-plate-ocr).",
    "Bản nhỏ hơn, kém chính xác hơn một chút.": "Smaller variant, slightly less accurate.",
    "Chấm khuôn mặt là người thật hay ảnh in, màn hình. Chỉ là lớp phụ, vẫn có thể bị qua mặt.": "Scores whether a face is a live person or a print/screen. An extra layer only; it can still be fooled.",
    "Apache-2.0 (Minivision Silent-Face-Anti-Spoofing, bản ONNX của yakhyo/face-anti-spoofing)": "Apache-2.0 (Minivision Silent-Face-Anti-Spoofing, ONNX export by yakhyo/face-anti-spoofing)",
    "YOLOv9-T 384 biển số": "YOLOv9-T 384 license plate",
    "YOLOv9-S 608 biển số": "YOLOv9-S 608 license plate",
    "Model tải lên.": "Uploaded model.",
    "Do người tải lên chịu trách nhiệm": "The uploader is responsible",
    "MIT theo repo open-image-models; trọng số huấn luyện bằng mã YOLOv9 (GPL-3.0), cần xác nhận pháp lý trước khi dùng thương mại": "MIT per the open-image-models repo; weights trained with YOLOv9 code (GPL-3.0), get legal confirmation before commercial use",
}


def translate(text: str | None, locale: str, **values) -> str | None:
    if text is None:
        return None
    out = EN.get(text, text) if locale == "en" else text
    return out.format(**values) if values else out


class ApiError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail

# Đẩy dữ liệu vào Nx Witness 6.1: mỗi tab một API

Áp dụng cho 5 tab ở khung bên phải Nx Desktop: Notifications, Motion, Bookmarks, Events, Objects.
Đã thử trên Nx Server 6.1.4 ngày 30 và 31/12/2026.

| Tab | API | Tình trạng |
|---|---|---|
| Notifications | `POST /rest/v4/events/generic` + một Event Rule | Đã chạy thử |
| Bookmarks | `POST /rest/v4/devices/{cameraId}/bookmarks` | Đã chạy thử |
| Motion | **Không có API đẩy** | Server tự tạo khi đang ghi hình |
| Events | Sự kiện ở mục 1 (hiện trong Event Log); analytics event: `.../metadata/event` + một Event Rule | Đã chạy thử, cần integration |
| Objects | `POST .../deviceAgents/{cameraId}/metadata/object` | Đã chạy thử, cần integration |

`{cameraId}` là ID camera trong Nx (chuột phải camera > Camera Settings > General).
Mọi giờ đều là **mili giây epoch (UTC)**.

**App gửi:** nút **Test** ở lịch sử lượt cho chọn Notification, Bookmark, Object, Event (`src/lib/nx.ts`, `src/lib/nx-event.ts`).
Mọi loại đều cộng `NX_TIME_OFFSET_MS` (mặc định 250) vào giờ của lượt, xem mục "Độ chính xác thời gian".

## Đăng nhập (dùng chung)

```
POST https://<server>:7001/rest/v4/login/sessions
{"username": "<user>", "password": "<password>"}
```

Trả về `token`. Các lệnh sau gửi kèm header `Authorization: Bearer <token>`.

## 1. Notification

```
POST /rest/v4/events/generic
{
  "state": "instant",
  "timestamp": "1798629220439",
  "source": "AI-Camera-green",
  "caption": "Phát hiện xe",
  "description": "Mô tả tuỳ ý",
  "deviceIds": ["<cameraId>"]
}
```

- `timestamp` là **chuỗi**.
- Thông báo chỉ hiện khi có Event Rule "Generic Event" với hành động "Desktop Notification".
- Màu: xem rule "AI Camera - do / vang / xanh". Đỏ là rule bật Force Acknowledgment. Vàng và xanh hiện giống nhau.

## 2. Bookmark

```
POST /rest/v4/devices/<cameraId>/bookmarks
{
  "name": "Xe tải",
  "description": "Mô tả tuỳ ý",
  "startTimeMs": 1798629215439,
  "durationMs": 15000,
  "tags": ["AI Camera"]
}
```

- Đặt `startTimeMs` = giờ phát hiện trừ 5000, `durationMs` = 15000 để đoạn đánh dấu chắc chắn chứa đối tượng.
- Chỉ có video để xem nếu lúc đó camera đang ghi hình.

## 3. Motion

Nx không có API cho phần này. Motion do server phân tích từ video (hoặc do camera báo về) và chỉ lưu khi camera
đang ghi hình. Muốn có mục trong tab Motion thì bật Recording cho camera.

## 4 và 5. Event và Object (cần integration)

Hai tab này chỉ nhận dữ liệu từ một "integration" đã được quản trị duyệt.

Chuẩn bị một lần:

1. Bật cho phép đăng ký: cài đặt site `allowRegisteringIntegrations` (mặc định **tắt**). Tắt lại sau khi đăng ký.
2. `POST /rest/v4/analytics/integrations/*/requests` để đăng ký (REST-only, khai báo loại object và event).
   Server trả về tài khoản riêng của integration.
3. `POST /rest/v4/analytics/integrations/*/requests/{requestId}/approve` bằng tài khoản quản trị.
4. Bật integration cho từng camera: `PATCH /rest/v4/analytics/engines/{engineId}/deviceAgents/{cameraId}` `{"isEnabled": true}`.
5. Muốn integration ở trạng thái online: mở WebSocket `wss://<server>:7001/jsonrpc` bằng tài khoản integration, gọi
   `rest.v4.analytics.subscribe`, và trả lời yêu cầu `rest.v4.analytics.engines.deviceAgents.create` bằng
   `{"type": "ok", "data": {"deviceAgentManifest": {...}}}`. Object vẫn lưu được khi không online.
   Ví dụ chính thức: github.com/networkoptix/nx_open_integrations, thư mục `python/analytics_api_integration`.

Sau đó đẩy bằng tài khoản integration:

```
POST /rest/v4/analytics/engines/<engineId>/deviceAgents/<cameraId>/metadata/object
{
  "timestampMs": 1798629220439,
  "durationMs": 3000,
  "objects": [{"typeId": "aicamera.vehicle", "trackId": "<uuid>", "boundingBox": "0.45,0.20,0.06x0.10"}]
}
```

```
POST /rest/v4/analytics/engines/<engineId>/deviceAgents/<cameraId>/metadata/event
{
  "timestampMs": 1798629220439,
  "events": [{"typeId": "aicamera.detection", "caption": "Phát hiện xe", "description": "Mô tả tuỳ ý", "isActive": true}]
}
```

`boundingBox` là `x,y,rộngxcao`, tính theo tỉ lệ 0 đến 1 của khung hình.

- Gửi nhiều điểm cùng một `trackId` (mỗi 0,2 giây) thì khung đi theo xe.
- Ảnh thu nhỏ: `POST .../metadata/bestShot` với `trackId`, `timestampMs`, `boundingBox`. Không kèm ảnh thì Nx tự cắt
  từ video (luồng phụ, đúng giờ đó), giờ lệch là cắt trượt. **App gửi kèm ảnh của lượt** (cắt quanh khung, lề 25%;
  lượt không có khung thì cả ảnh) nên ảnh thu nhỏ không phụ thuộc giờ:
  `"imageData": [-1, -40, ...], "imageDataFormat": "image/jpeg"`. `imageData` là **mảng số** của các byte file JPEG;
  Nx đọc là `char`, trên máy chủ x86_64 là có dấu (-128..127). Máy chủ ARM cần 0..255 (app chưa hỗ trợ).
  Đã thử 31/12 trên Nx 6.1.4 (Windows): `.../objectTracks/{id}/bestShotImage.jpg?deviceId=...` trả đúng ảnh đã gửi.

### Analytics event cần một Event Rule

Không có rule khớp thì server trả 200 nhưng không ghi gì. Rule đã chạy được trên Nx 6.1.4 (tài khoản quản trị):

```
POST /rest/v4/events/rules
{
  "event": {"type": "analytics", "state": "instant",
            "devices": {"acceptAll": false, "ids": ["<cameraId>"]},
            "eventTypeId": "aicamera.detection",
            "caption": {"value": "", "checkType": "containsKeywords"},
            "description": {"value": "", "checkType": "containsKeywords"}},
  "action": {"type": "writeToLog", "intervalS": 0},
  "enabled": true,
  "comment": "AI Camera - analytics event"
}
```

- Chọn camera bằng khoá **`devices`**. Tài liệu server ghi `deviceId` là sai: khoá đó bị bỏ qua nên báo
  `Select at least one camera`.
- `intervalS` mặc định 60 (gộp sự kiện), phải đặt 0.
- Device agent phải bật cho camera trước thì camera mới hợp lệ. Đẩy `metadata/event` không cần integration online.
- App tự lo khi gửi loại Event: tìm rule theo `comment`; chưa có thì tạo; thiếu camera thì `PATCH` thêm camera (giữ
  camera cũ); không đụng rule khác; vừa tạo hoặc sửa thì chờ 3 giây. Rule bị tắt thì app báo lỗi, không tự bật lại.
  Nhánh `PATCH` thêm camera mới thử bằng máy chủ giả.

## Màu trên timeline

Màu theo loại dữ liệu, không chọn được qua API.

| Màu | Là gì | Khi nào thấy | Cách tạo |
|---|---|---|---|
| Xanh lá | Có video ghi hình | Luôn hiện | Bật Recording |
| Đỏ | Motion | Mở tab Motion (Smart Motion Search) | Server tự tạo |
| Vàng | Object phát hiện được | Tab Objects | API object, hoặc camera tự gửi |
| Xanh dương | Bookmark | Mở tab Bookmarks | API bookmark |

Nguồn: Nx Witness User Manual 5.0, trang 45, 48, 235, 241, 243
(<https://netcamcenter.nl/media/documents/Nx-Witness-5.0-User-Manual-compressed_2023-08-16-133212_zzds.pdf>, bản đại lý đăng lại).
Camera Bosch 10557 tự gửi object vào Nx (110 object trong 30 phút), nên có vạch vàng kể cả khi app không gửi gì.

## Độ chính xác thời gian

- Server lưu đúng giờ gửi lên, đến từng mili giây (đã đọc ngược lại với notification và bookmark).
- Giờ app ghi và video Nx **không khớp cố định**. QA đo trên 10557 ngày 31/12, mức bù trúng nhất so với giờ lượt
  dao động: -1700, -900 đến -500, -200, -100, -100, +200 ms. Số +1500 dùng trước đó đo sai (xe đã đi qua mất).
- Một nguyên nhân đã sửa: giờ lượt từng lấy sau khi nhận diện xong, lẫn thời gian chờ trong hàng đợi (đổi theo tải).
  Nay là giờ đọc đúng khung hình đã chụp ảnh (`ai/app/sources.py`); số đo sau khi sửa ở dòng dưới.
- App cộng `NX_TIME_OFFSET_MS` (mặc định **+250** ms) vào giờ gửi của mọi loại. Đo trên 10 lượt ở camera 10557: khung trúng 7/10, một phần 1/10, trượt 2/10.
  Không số cố định nào trúng hết vì xe nhỏ chạy nhanh chỉ nằm trong khung khoảng 0,1-0,2 giây. Chỉnh trong `.env` nếu cần.
- Vẫn còn dao động: khung object vẽ chạy trên video có thể lệch khỏi xe đang chạy nhanh. Ảnh thu nhỏ không bị ảnh
  hưởng (app gửi ảnh kèm); bookmark phủ từ 5 giây trước tới 10 giây sau nên vẫn chứa đối tượng.

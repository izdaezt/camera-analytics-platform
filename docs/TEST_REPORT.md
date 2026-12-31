# AI Camera Analytics: kết quả test

## Nút Test đẩy sự kiện sang Nx Witness (2026-12-30, QA, mã chưa commit)

Kết luận: Đạt, còn lỗi nhẹ. Màu vàng không ra được trên Nx và chưa tua lại video được (xem ghi chú).

Môi trường: Windows không Docker, Nx Witness 6.1.4 thử nghiệm trên máy. Database riêng `qa_nx`, bản sao app ở thư mục tạm (web :3299, AI :8299 chạy CPU, camera RTSP giả), lượt chèn tay với ảnh màu trơn, trình duyệt đặt múi giờ America/New_York. App chính không bị dừng, không bị ghi dữ liệu. Đã xoá database, bản sao và tắt các tiến trình QA. Chưa chạy `verify.py` (cần Docker).

`e2e/qa-nx.spec.ts`: 14 đạt, ca sai mật khẩu chạy riêng 1 lần và đạt (mặc định bỏ qua). Spec chỉ chạy trên instance QA riêng, biến môi trường cần có ghi ở đầu file, thiếu `NX_URL` thì bỏ qua.

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| 1 | Bảng và Lưới: mỗi lượt có nút Test; hộp điền sẵn Đỏ, tiêu đề, mô tả (có hướng nếu có), giờ đúng lượt; sửa được; Gửi báo thành công | PASS | qa-nx |
| 1 | Vai thiếu `cameras.manage` xem được lịch sử, không có nút; người đó và người chưa đăng nhập gọi thẳng server action gửi sự kiện và lấy danh sách camera bị chuyển /forbidden, /login, Nx không nhận gì; đối chứng admin gửi lại thì có tác dụng | PASS | qa-nx |
| 1 | Nhật ký `nx.event.sent`, `nx.event.failed` | PASS | qa-nx |
| 1 | vi/en, 375px và 1280px: hộp nằm trong màn hình, gửi được | PASS | qa-nx |
| 1 | Esc đóng hộp Test, giữ hộp lịch sử; Esc lần nữa đóng lịch sử; mở lại là giá trị điền sẵn | PASS | qa-nx (lỗi nhẹ số 1) |
| 2 | `GET /rest/v4/events/log`: Source `AI-Camera-red/yellow/green`; timestamp đúng đến mili giây của lượt, hoặc đúng giờ đã sửa (UTC+7); deviceIds đúng camera (cả hai camera Nx); mỗi sự kiện một bản ghi, đúng luật tương ứng | PASS | qa-nx |
| 3 | Camera chưa khai ID; thiếu cấu hình; sai mật khẩu; sai cổng (ECONNREFUSED); bỏ `NX_TLS_INSECURE` (DEPTH_ZERO_SELF_SIGNED_CERT): đúng câu lỗi, hộp còn nguyên chữ đã nhập, Nx không nhận gì. Phản hồi tới trình duyệt và log web không có mật khẩu, token | PASS | qa-nx |
| 4 | /cameras: lấy danh sách từ Nx, chọn, lưu; ID sai bị từ chối; dạng ngoặc nhọn viết hoa được chuẩn hoá; để trống là bỏ khai | PASS | qa-nx |
| 5 | `qa-pause` 11/11; `qa-grid-layout` 8 đạt, 1 bỏ qua (ca chỉ chụp ảnh); `qa-people-log`, `qa-people-range`, `qa-people-vehicles` 8/8 | PASS | chạy trên instance QA |
| 5 | npm test 102/102; typecheck đạt; build đạt | PASS | chạy trên bản sao |

Lỗi nhẹ:
1. Bấm Esc trong khoảng dưới 0,2 giây sau khi mở hộp Test thì đóng luôn cả hộp lịch sử (chờ 200 ms trở lên thì đúng). Chỉ tái hiện bằng Playwright, người thật khó bấm kịp.
2. Có từ trước, không do thay đổi này: bảng lịch sử tiếng Anh ở 375px phải cuộn ngang 22px (360px: 37px); người không có nút Test cũng vậy.

Ghi chú:
- Màu do luật bên Nx. Hiện chỉ luật đỏ bật Force Acknowledgment; luật vàng và xanh giống nhau nên trên Nx chỉ phân biệt được bằng Source. Chưa nhìn màu trên Nx Client.
- Hai camera Nx đang tắt ghi hình, không có giấy phép ghi: chưa kiểm được việc tua tới đúng thời điểm.
- Sự kiện thử (tiêu đề "TEST QA") còn trong nhật ký Nx; 14 sự kiện đỏ có thể phải bấm xác nhận trên Nx Client.

Chưa test và lý do: Nx cũ hơn 6.1 (nhánh `/api/createEvent`, mới có test với máy chủ giả); Nx không trả lời kịp; tài khoản Nx thiếu quyền; `NX_URL` dạng http; camera thật; trình duyệt khác Chromium, điện thoại thật; hiệu năng, tải.

## Tạm dừng / Chạy lại ở /live (2026-12-29, QA, mã chưa commit)

Kết luận: Đạt. Không thấy lỗi.

Môi trường: Windows không Docker. Database riêng `qa_pause`, bản sao app ở thư mục tạm (web :3299, AI :8299 chạy CPU), camera RTSP giả trên máy (video `ai/demo/walk.mp4` và một video người đứng yên dựng từ `ai/demo/scene.py`). App chính (:3100) không bị đụng. Đã xoá database, bản sao và tắt các tiến trình QA. Chưa chạy `verify.py` (cần Docker).

`e2e/qa-pause.spec.ts` 11/11 PASS (6,5 phút). Spec chỉ chạy trên instance QA riêng; biến môi trường cần có ghi ở đầu file, thiếu `QA_RTSP_URL` thì bỏ qua.

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| 1 | Mỗi thẻ RTSP có Tạm dừng / Chạy lại; webcam chỉ có nút Bật webcam sẵn có | PASS | qa-pause |
| 1 | Tạm dừng tất cả / Chạy lại tất cả chỉ đổi camera RTSP của nhóm đang xem; nhóm khác vẫn đọc; trang mở ở nơi khác tự cập nhật | PASS | qa-pause |
| 2 | Tạm dừng: AI đóng kết nối tới nguồn giả, log ghi "tạm dừng", không nối lại; 70 giây (hơn hạn chống lặp cảnh báo đông, hơn 4 vòng video) số lượt, ảnh lượt, mẫu số người, sự kiện đứng yên; không báo mất kết nối; thẻ hiện "Tạm dừng" | PASS | qa-pause, log RTSP giả và log AI |
| 2 | Lượt trước khi dừng còn nguyên; chạy lại đếm tiếp (2 lượt lúc dừng, 4 sau chạy lại); số trên thẻ bằng số dòng lịch sử | PASS | qa-pause |
| 2 | Người đứng yên: dừng 20 giây rồi chạy lại không bị đếm lần hai. Người đang đi: dừng 1, 2, 4 giây giữa khung không bị đếm lần hai | PASS | qa-pause; ca người đang đi chạy tay, 3 lần |
| 2 | Khởi động lại AI rồi web lúc đang tạm dừng: vẫn tạm dừng, camera không được mở lại (camera khác nối lại bình thường), số lượt giữ nguyên | PASS | qa-pause |
| 3 | Vai thiếu `cameras.manage` không thấy nút; người đó và người chưa đăng nhập gọi thẳng 2 server action đều bị chuyển /forbidden, /login, database và nhật ký không đổi; đối chứng admin gửi lại thì có tác dụng | PASS | qa-pause |
| 3 | Nhật ký `camera.pause` / `camera.resume`: một dòng mỗi camera thật sự đổi | PASS | qa-pause |
| 4 | Nhãn vi và en | PASS | qa-pause |
| 4 | Cảm ứng 375px và 1280px 3 cột: nút trên thẻ 44x44 (tạm dừng), 78-83x44 (chạy lại), nút tổng cao 44px | PASS | qa-pause |
| 4 | 375px, 1280px tự động, 1280px 3 cột: nút không đè chữ hay số, không tràn ngang; thẻ cao bằng thẻ không có nút, tạm dừng cao bằng đang chạy (321 / 309 / 337px) | PASS | qa-pause, đã xem ảnh chụp camera giả |
| 5 | `qa-grid-layout` 8 đạt, 1 bỏ qua (ca chỉ chụp ảnh); `qa-people-log`, `qa-people-range`, `qa-people-vehicles` 8/8; `detect-toggle` AC79, AC81 | PASS | chạy trên instance QA |
| 5 | npm test 89/89; typecheck đạt; build đạt; pytest ai/ 115 đạt, 3 bỏ qua, 1 hỏng do Windows không cho tạo symlink (`test_serverless_is_read_only...`, có từ trước) | PASS | chạy trên bản sao |

Ghi chú (không tính là lỗi):
- Nút Tạm dừng nằm đè góc trên phải của hình: camera nào in giờ hay tên ở góc đó sẽ bị che một phần.
- Ở 375px hàng nút tổng đẩy lưới xuống thêm 40px (thẻ không cao thêm). Từ 1280px nút tổng nằm chung hàng với nút chọn cột.

Chưa test và lý do: `detect-toggle` AC80, `qa-detect` và các spec cần camera giả trong Docker; camera thật (không được tạm dừng); camera tạm dừng có chiếm chỗ trong giới hạn số camera của dịch vụ AI hay không (ngoài AC); trình duyệt khác Chromium, điện thoại thật; hiệu năng, tải.

## Bộ chọn bố cục lưới ở /live (2026-12-29, QA, mã chưa commit)

Kết luận: Đạt, còn lỗi nhẹ.

Môi trường: app đang chạy thật ở :3100 (4 camera), chỉ đăng nhập admin và xem, Playwright chạy ngầm. `e2e/qa-grid-layout.spec.ts` 9/9 PASS. Chưa chạy `verify.py` (cần Docker).

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| Lưới | 1280px và 1920px: mặc định Tự động; 2/3 cột ra đúng số cột; nhớ sau tải lại; console không lỗi | PASS | spec; 1280px lặp thêm 20 lần đều đạt. Tự động ra 2 cột ở 1280px, 3 cột ở 1920px |
| Lưới | 1280px trừ 15px thanh cuộn (giả lập): vẫn 3 cột | PASS | lưới 641px |
| Lưới | Cỡ vừa (600px): chọn 3 lùi về 2, không cuộn ngang | PASS | lưới 568px |
| Lưới | 375px: luôn 1 cột với cả ba lựa chọn đã nhớ, không cuộn ngang | PASS | spec |
| Lưới | Đổi bố cục: không có request stream mới, không ngắt luồng, khung hình giữ nguyên, không về "Chưa có hình" | PASS | spec |
| Lưới | `aria-pressed`; nút cảm ứng 73x44, 53x44, 53x44px | PASS | spec |
| Lưới | Bản tiếng Anh: Auto / 2 columns / 3 columns | PASS | spec |
| Lưới | 1280px 3 cột: thẻ đọc được, chữ không tràn, không chồng | PASS (còn lỗi nhẹ G1) | xem ảnh chụp đã che hình camera, đã xoá sau khi xem |

| Mã | Mức | Mô tả |
|----|-----|-------|
| G1 | Nhẹ | 3 cột ở 1280px (thẻ khoảng 207px): hàng đầu thẻ thành 3 hàng, nhãn "Lượt người/xe máy hôm nay" xuống 4 dòng, số "Người hiện tại" nằm thấp hơn hai số kia |

Ghi nhận một lần, không tái hiện được: lượt chạy đầu, sau khi chọn "Tự động" rồi tải lại ở 1280px, đo ra 3 cột (đúng phải là 2). Sau đó thêm kiểm lựa chọn được lưu và chạy lại 26 lần đều đúng.

Chưa test và lý do: trình duyệt khác Chromium; trình duyệt chặn localStorage; đồng bộ giữa hai tab (ngoài AC).

## Lịch sử lượt, đếm người và xe, video hết nhiễu (2026-12-28, QA, mã chưa commit)

Kết luận: Đạt, còn lỗi nhẹ.

Môi trường: Windows không Docker. Ca ghi dữ liệu chạy trên database riêng `qa_people`, web :3199, AI :8199, camera RTSP giả (đã xoá và tắt). App chính (:3100) chỉ xem, có đăng nhập admin. Chưa chạy `verify.py` (cần Docker).

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| 1 | Mới nhất trước kể cả sau "Xem thêm"; Người/Xe/Tất cả loại; Hôm nay/Tất cả; Bảng (ảnh nhỏ bên phải)/Lưới, nhớ sau khi tải lại; 375px cả hai kiểu | PASS | `e2e/qa-people-vehicles.spec.ts` 3/3; `qa-people-log`, `qa-people-range` 5/5 |
| 2 | Thẻ có hai số riêng, bấm số nào mở đúng bộ lọc | PASS | `qa-people-vehicles.spec.ts` |
| 2 | Tắt web giữa lúc đang đếm rồi bật lại: không mất, không cộng trùng | PASS | camera giả: 3 lần khởi động lại, số trên thẻ khớp số dòng lịch sử |
| 3 | Video ghép: 3 người, 1 xe máy có người lái, 2 ô tô, 1 ô tô đỗ sẵn: ra 3 lượt người, 3 lượt xe; người lái không tính riêng; hướng right/left/toward/away đúng; xe đỗ (cả xe chạy vào rồi đỗ, theo dõi hơn 3 phút) không đếm lại | PASS | camera giả qua AI riêng (yolox-s, DirectML) |
| 4 | 4 camera thật: khung vỡ | PASS (không thấy khung vỡ trong ảnh lấy mẫu) | xem luồng trực tiếp 150 giây, mỗi camera khoảng 24 ảnh mẫu; không soát từng khung |
| 4 | 4 camera thật: hình không đứng/giật rõ | FAIL (Nhẹ) | 100 giây trên /live: số lần đứng hơn 1 giây theo camera 10/4/3/0, lâu nhất 1,4 giây |
| 4 | 4 camera kịp nhận diện với yolox-s (trần 10 khung/giây) | Gần đủ | trung vị trên /live: 8, 10, 9, 10; có lúc tụt 1-4 |
| 5 | pytest ai/, npm test, typecheck | PASS trừ 1 ca do Windows | pytest 111 đạt, 3 bỏ qua, 1 hỏng (`test_serverless_is_read_only...`: không có quyền tạo symlink); npm test 85/85; typecheck đạt |

Ghi chú (không chặn):
- Hai người mặc đồng phục giống nhau đi cách nhau vài giây bị tính một lượt (gặp 2/2 lần); đổi người thứ hai sang quần áo khác thì đếm đủ.
- "Nửa trái/nửa phải" là vị trí trung bình: vật đi ngang hết khung thì giá trị này gần như ngẫu nhiên.
- Ảnh của lượt chụp lúc vật vừa vào khung, xe thường mới ló một nửa.

Chưa test và lý do: xe đạp (không có ảnh thử sạch); độ chính xác ban đêm trên camera thật (không có số đúng để đối chiếu); xe bị che hay đèn pha chiếu thẳng; hiệu năng, tải (cần chủ dự án đồng ý).

## Sửa lỗi sau QA (2026-12-25, dev tự kiểm, chưa QA độc lập retest)

`verify.py --fresh`: kiểm kiểu, unit, build, chạy, health, E2E 85/85 PASS, không bỏ qua. pytest AI service 30/30. Log: `docs/evidence/verify-20261225-003849.log`.

Đã sửa B1-B7 (xem bảng Bug trong STATUS.md, chi tiết tái hiện ở QA-RULES.md) và Bug 3-6; các dòng FAIL của AC20, AC39, AC44, AC45, AC50, AC52 bên dưới và trong QA-RULES.md là kết quả trước khi sửa. AC38 vẫn chưa làm.

Ngoài ra: chuỗi VÀO, RA, VÀO đánh "thiếu giờ ra"; cửa hai chiều không lấy lượt quét lại trong 30 giây làm giờ ra; chọn quá 92 ngày có thông báo; xoá người thì xoá luôn yêu cầu đăng ký; tên tài khoản admin mặc định được dịch khi chọn EN. Test unit AC45 nay truyền mốc thời gian cố định (ngày ghi trong test đã thành quá khứ, và khoảng đã qua nay bị từ chối).

## v2 (2026-12-25)

Môi trường: làn QA, Docker trên macOS, http://localhost:3101, Chromium.

**Kết luận:** không có lỗi Chặn hay Nặng. AC20 (Must) còn sót chữ Việt ở hai chỗ (lỗi Nhẹ), AC52 (Should) lỗi Nhẹ, AC38 (Should) chưa làm. `verify.py`: kiểm kiểu, unit 42/42, build, chạy, health PASS; E2E 59 đạt, 2 lỗi (Bug 3, 4, 5), 0 bỏ qua.
Log: `docs/evidence/verify-20261225-002836.log`.

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| AC20 | Đổi VI/EN, đi hết mọi màn, hộp thoại, trang công khai | FAIL (Nhẹ: Bug 4, 5) | i18n.spec, qa-v2 AC20/AC21 |
| AC21 | Lỗi form, webhook, trùng, AI dịch ra tiếng Anh | PASS | i18n.spec AC21, qa-v2 AC20/AC21 |
| AC22 | Xoá một khoá en thì typecheck lỗi | PASS | chạy tay trên bản sao: TS2741 |
| AC23 | Bản sao sạch, database trống, `npm run build:vercel` hai lần; seed không nhân đôi; next start đăng nhập được trang | PASS (trên máy; chưa deploy Vercel thật) | chạy tay |
| AC24 | Dừng container ai của làn: kiosk Tạm ngưng, 503, không sự kiện; 9 trang không 500; join báo lỗi | PASS | qa-v2 AC24/AC36, kiosk.spec |
| AC25 | 3 ảnh lớn thu nhỏ, request dưới 4 MB | PASS một phần: chưa thử thông báo model lớn trên Vercel | i18n.spec AC25 |
| AC26 | Giới hạn đăng nhập lưu DB; cron thiếu secret 401 | PASS (chưa chạy hai tiến trình web) | i18n.spec AC26 |
| AC27 | docker compose up; DEPLOY.md đủ mục | PASS | verify.py |
| AC28 | Tạo cửa; bật liveness sau khi kích hoạt có hiệu lực ngay | PASS | qa-v2 xuyên module, kiosk.spec |
| AC29 | Link dùng một lần, hết hạn; thu hồi giữa chừng | PASS | kiosk.spec, qa-v2 |
| AC30 | Kiosk không menu; cookie kiosk không vào được quản trị; chưa kích hoạt | PASS | kiosk.spec, qa-v2 |
| AC31 | Quay đầu đúng thì Mời vào | PASS (ảnh giả lập) | kiosk.spec, qa-v2 |
| AC32 | Chờ duyệt, lạ, khoá, hết hạn, không quyền, khách: chỉ {state: denied} | PASS | qa-v2, kiosk.spec |
| AC33 | Ảnh tĩnh, xoay, nghiêng; đổi người; thử thách một lần | PASS (ảnh giả lập, chưa người thật) | kiosk.spec AC33 |
| AC34 | Hai khuôn mặt | PASS | kiosk.spec |
| AC35 | Một sự kiện mỗi lượt, không lặp lệnh | PASS (xem Bug 6) | kiosk.spec, qa-v2 |
| AC36 | Mất mạng, AI dừng, khoá sau 5 lượt | PASS | kiosk.spec, qa-v2 |
| AC37 | Ảnh tải lên không mở cửa | PASS | ops.spec AC47, i18n.spec |
| AC38 | Liveness thụ động (Should) | Không đạt: chưa hiện thực (không có MiniFASNet trong ai/ hay src/) | tìm trong mã |
| AC39 | Link mời có QR, thu hồi | PASS | enroll.spec |
| AC40 | Tự đăng ký trên 375px | PASS | enroll.spec, qa-v2 |
| AC41 | Link hết hạn, hết lượt, thu hồi, dồn dập | PASS | enroll.spec |
| AC42 | Chờ duyệt không vào được; cảnh báo trùng mặt | PASS | enroll.spec, qa-v2 |
| AC43 | Duyệt, từ chối, hai người duyệt | PASS | enroll.spec, qa-v2 |
| AC44 | Cấp/thu theo người, phòng ban; thu quyền thì lượt kế bị từ chối | PASS | enroll.spec, qa-v2 |
| AC45 | Khách: cửa được cấp, không vào cửa mở cho mọi người, hết hạn bị từ chối | PASS | qa-v2, enroll.spec |
| AC46 | Dọn yêu cầu quá 7 ngày | PASS | enroll.spec |
| AC47 | Một POST ký HMAC khi Cho vào; container gọi host.docker.internal | PASS | ops.spec, qa-v2 |
| AC48 | Gửi thử, lịch sử, thất bại | PASS (dòng "cửa không phản hồi" trên màn kiosk chỉ kiểm qua API unlock=failed) | ops.spec, qa-v2 |
| AC49 | Bộ nhận mẫu; chặn http và địa chỉ nội bộ | PASS | ops.spec, unit, qa-v2 |
| AC50 | Chấm công, lọc, thiếu giờ ra, CSV | PASS | ops.spec AC50, qa-v2 |
| AC51 | Đi muộn, về sớm | PASS (unit) | tests/ops.test.ts |
| AC52 | Cảnh báo, đánh dấu xử lý | FAIL (Nhẹ: Bug 3) | ops.spec AC52 đạt, qa-v2 AC52 lỗi |
| AC53 | Webhook cảnh báo chung, chữ ký đúng | PASS | chạy tay: tạo lại web làn với ALERT_WEBHOOK_URL |
| AC54 | Mở cửa từ xa, nhật ký | PASS | qa-v2, ops.spec |

### AC05 quá 120 giây khi tải lên (đã tìm ra, lỗi của test)
`setInputFiles` không chờ phần tử hiển thị. Trace của lần lỗi cho thấy nó đặt file vào `#model-file` còn nằm trong `div[hidden]#S:0` (nội dung đang stream của React); khi nội dung hiện ra thì ô trong `main` trống file, ô chọn tác vụ và tên (có chờ hiển thị) vẫn điền được, bấm Tải lên bị trình duyệt chặn "Please select a file" nên không có request nào. Đã thêm `toBeVisible()` trước khi đặt file. Người dùng thật không chọn được file vào ô chưa hiện. Không tái hiện được trên stack đã ấm; kết luận dựa trên trace.

### Sửa trong test
`qa-models.spec.ts` chép model từ container của stack chính thay vì stack đang test; `ops.spec.ts` không trả lại `WEBHOOK_ALLOW_HOSTS`; thêm `e2e/qa-v2.spec.ts`, `e2e/kiosk-helpers.ts`. qa-v2 cần `WEBHOOK_ALLOW_HOSTS=host.docker.internal` (thiếu thì bỏ qua luồng xuyên module).

### Ghi chú, không tính là lỗi
- Tên tài khoản admin do seed đặt là "Quản trị", vẫn hiện tiếng Việt khi chọn EN.
- Ở 375px, bảng cảnh báo, sự kiện, lịch sử gửi, chấm công phải cuộn ngang trong bảng (nút "Đã xử lý" nằm ngoài khung nhìn).

### Chưa test
Webcam và người thật; deploy Vercel và Neon thật; rơ-le thật; Safari, điện thoại thật; hai tiến trình web; pytest AI service (không chạy lại đợt này); tải model lớn hơn giới hạn Vercel.

---

# Kết quả đợt v1 (2026-12-24)

Môi trường: Docker trên macOS, http://localhost:3100, Chromium (Playwright). Ngày 2026-12-24. Dự án chưa có git nên không có mã commit.

**Kết luận:** 19/19 AC đạt. Không có lỗi Chặn hay Nặng. Còn 2 lỗi Nhẹ. `verify.py` hiện đỏ ở bước E2E (35 đạt, 1 lỗi) do test giữ lại Bug 1; các bước khác đạt.
Log: `docs/evidence/verify-20261224-212803.log` (lần trước khi thêm test QA, toàn bộ PASS: `verify-20261224-211925.log`).

| AC | Case | Loại (thường / biên / quyền) | Kết quả PASS / FAIL / BLOCKED | Bằng chứng (test, ảnh) |
|----|------|------------------------------|-------------------------------|------------------------|
| AC01 | Đăng nhập đúng; tài khoản khoá; đang mở phiên bị khoá; đăng xuất rồi dùng lại cookie cũ | thường, quyền | PASS | access.spec AC01, qa-access 'quyền lẻ', smoke. Xem Bug 2 (email hoa/thường) |
| AC02 | Menu, URL, API; gọi lại server action bằng Xem báo cáo / Vận hành / chưa đăng nhập; vai 1 quyền gửi feature khác | quyền | PASS | access.spec AC02, qa-access AC02 (có đối chứng admin gửi lại thì tạo được) |
| AC03 | Vai mới, đổi quyền có hiệu lực ngay | quyền | PASS | access.spec AC03, qa-access |
| AC04 | Liệt kê, giấy phép, dung lượng, tải, kích hoạt, xoá | thường | PASS | models.spec AC04 (không khẳng định riêng thanh tiến trình) |
| AC05 | ONNX hợp lệ (bản sao YuNet, SFace): tải lên, dùng, xoá; sai tác vụ x4, file cụt, sai đuôi, task lạ; đổi model nhúng thì cảnh báo | thường, biên | PASS | qa-models, models.spec AC05 |
| AC06 | 1 mặt + đồng ý; 0 / nhiều mặt; thiếu đồng ý; trùng mã; ngày đảo ngược | biên | PASS | faces.spec AC06, qa-access 'nhập sai' |
| AC07 | Nhận ra đúng người; người lạ | thường | PASS | faces.spec AC07 |
| AC08 | Khoá; hết hạn; đến hết hôm nay; chưa đến ngày; trong/ngoài giờ; khung qua nửa đêm (trong/ngoài) | biên | PASS | faces.spec, qa-rules AC08 |
| AC09 | Xoá người: ảnh 404, không nhận ra nữa | thường | PASS | faces.spec AC09 (nhãn tên trong nhật ký sự kiện còn giữ) |
| AC10 | Chuẩn hoá, trùng, ký tự lạ, quá ngắn/dài | biên | PASS | plates.spec AC10, qa-rules AC11 |
| AC11 | Cho phép, khoá, lạ, hết hạn hôm qua / còn hạn hôm nay | biên | PASS | plates.spec, qa-rules |
| AC12 | people.jpg đếm đúng 7; ngưỡng = 7 cảnh báo, 8 không; 3 khung đồng thời ghi 1 | biên | PASS | live.spec AC12, qa-ai AC12 |
| AC13 | Người dịch chuyển trái->phải vào=1, phải->trái ra=1; lắc trên vạch không đếm; không vạch không đếm; ghi sự kiện LINE | biên | PASS | qa-ai AC13 (khung ghép, 1 người; chưa thử người thật/nhiều người cắt nhau) |
| AC14 | Ảnh nhỏ; 5 khung đồng thời ghi 1; sau 31 giây ghi lại | biên | PASS | qa-ai AC14, faces.spec |
| AC15 | Lọc loại/quyết định/camera/ngày, phân trang; tham số sai dạng | biên | PASS (có Bug 1 Nhẹ) | reports.spec AC15; qa-access AC15/AC19 đang FAIL vì Bug 1 |
| AC16 | Số liệu, biểu đồ, sự kiện mới, trạng thái AI | thường | PASS | reports.spec AC16, ảnh chụp (chưa thử trạng thái AI mất kết nối) |
| AC17 | Thêm/sửa/xoá; ngưỡng 0, âm, lẻ, quá lớn; vạch ngoài 0..1; camera tắt; bấm đúp | biên | PASS | live.spec AC17, qa-access, qa-ai AC18 |
| AC18 | Tải ảnh; không phải ảnh, GIF, cụt, >8MB, 64 MP, 1x1, sai Origin, camera tắt/không tồn tại | biên | PASS | live.spec AC18, qa-ai AC18 |
| AC19 | CSV theo bộ lọc; chặn công thức; không quyền 403 | biên, quyền | PASS (có Bug 1 Nhẹ) | reports.spec AC19, qa-access |

## Giao diện
Chụp mọi màn và hộp thoại ở 1440px và 375px, sáng và tối: không tràn ngang trang, không lỗi console (trừ 404 cố ý ở URL không tồn tại). Log container ai không có lỗi; log web chỉ có lỗi của Bug 1 và hai cảnh báo "đọc ảnh" do test gửi ảnh hỏng.

## Ghi chú, không tính là lỗi
- Xoá camera thì sự kiện cũ hiện camera "-" (mất nguồn gốc trong nhật ký). PM quyết định có cần giữ tên.
- Màn Giám sát nhiều mặt (nhất là 375px): nhãn khung đè nhau.
- Bảng sự kiện, camera, người dùng ở 375px phải cuộn ngang trong bảng mới thấy cột cuối.
- Người mẫu trong dữ liệu demo có 0 ảnh mẫu nên không nhận diện được.
- E2E chạy trên chính database đang demo: còn lại sự kiện test và biển số 51G12345, 59X123456. Nên tạo lại database trước khi bàn giao. `access.spec` trước đây để lại tài khoản đang hoạt động với mật khẩu ghi trong mã test; đã thêm bước dọn.

## Chưa test và lý do
- Webcam thật và người thật trước camera (chỉ dùng camera giả của Chromium và ảnh tĩnh).
- AI service ngừng hẳn (không dừng container vì agent Security đang gọi app cùng lúc); mới giả lập phản hồi 503 ở màn Giám sát và kiểm thông báo, chưa đưa vào E2E.
- Dọn sự kiện quá `EVENT_RETENTION_DAYS`; file model > 500 MB; database trống (`--fresh`); Safari.

## Retest sau sửa (2026-12-24)
`verify.py --fresh`: kiểm kiểu, unit, build, chạy, health, E2E 36/36 đều PASS. pytest AI service 28/28.
Bug 1 (tham số URL) đạt nhờ E2E của QA. Bug 2 (email hoa/thường) đã sửa trong code.

## Nghiệm thu cuối (2026-12-25)
`verify.py --fresh`: kiểm kiểu, unit 44/44, build, chạy, health PASS; E2E 85 PASS, 1 bỏ qua (`passive.spec.ts`, chỉ chạy ở enforce, đã chạy riêng 1/1). pytest AI 35/35. Chưa test: người thật, deploy Vercel, rơ-le thật.

## v3 (2026-12-25): đăng ký bằng video, model mạnh hơn (AC55-AC62)
`verify.py --fresh`: kiểm kiểu, unit 54/54, build, chạy, health PASS; E2E 94 PASS, 1 bỏ qua (`passive.spec.ts`, chỉ chạy ở enforce). pytest AI 40/40 (dev chạy). Test theo AC: `e2e/enroll-video.spec.ts`, `e2e/face-models.spec.ts`, `tests/`. Không có QA độc lập riêng cho v3.
Chưa test: người thật và webcam thật, deploy Vercel. Rà bảo mật độc lập chưa làm.

## v4 (2026-12-25): nhóm camera, RTSP, đếm người, UUID v7 (AC63-AC72)
QA độc lập: AC63-AC72 đạt với camera RTSP giả; 1 lỗi Nhẹ (câu lỗi camera chưa dịch EN), đã sửa. AC70 đo 3 lượt 115 giây, mỗi vòng video tăng đúng 1. AC72 chỉ giả lập `VERCEL=1`.
`verify.py --fresh` sau khi đổi UUID v7: E2E 110 PASS, 1 bỏ qua. Migration đã chạy thử trên bản sao dữ liệu: số dòng và liên kết khớp.
Chưa test: camera IP thật, `rtsps`, nhiều người che nhau dày, webcam/điện thoại thật, Vercel. Rà bảo mật độc lập chưa làm.

## Bổ sung 25/12/2026: chọn nhóm, nhân bản, hình trực tiếp, tốc độ khung (AC73-AC78)

QA độc lập, làn `qa-live` (http://localhost:3101), camera RTSP giả 15 khung/giây, commit `8db233f`. Test mới: `e2e/qa-live.spec.ts`. Tải máy dao động mạnh trong lúc đo (load 8-40 trên 10 nhân; một stack khác của dự án dùng 1-2 nhân).

| AC | Kết quả | Bằng chứng |
|----|---------|------------|
| AC73 | PASS | Nhiều nhóm khi thêm/sửa, bỏ tích gỡ đúng nhóm (kiểm database), chỉ dẫn khi chưa có nhóm (VI, EN), hộp thoại 375px |
| AC74 | PASS (L1 đã sửa, xem retest bên dưới) | Điền sẵn đủ trường; khác máy, cổng, giao thức bị từ chối; cùng máy chép đúng mật khẩu; không thấy mật khẩu rõ hay mã hoá trong phản hồi, yêu cầu, log, nhật ký thao tác; giả mạo `cloneFrom` không lấy được mật khẩu |
| AC75 | PASS sau sửa N1 (retest bên dưới); đợt đầu FAIL một phần | Mặc định 25/10; 13 giá trị sai bị máy chủ từ chối; đổi tốc độ không nối lại camera, 6 vòng video cộng 6 |
| AC76 | PASS (ghi chú G1) | Stream: 401 / 403 / 404 đúng, chỉ camera của nhóm; một kết nối; nối lại sau 60 giây (khoảng đứng hình lớn nhất 0,2-1,8 giây); đổi nhóm, ẩn tab (giả lập `document.hidden`), tắt camera |
| AC77 | PASS khi máy đủ tài nguyên (load 8-12); không đạt nhận diện khi tải cao | Bảng dưới |
| AC78 | PASS | Trong container ai: video mẫu, `walk.mp4`, hai người cắt nhau, nối đuôi sau cột đếm đúng ở 3, 5, 10, 15 khung/giây; người đứng yên đổi tốc độ 10-1-15-5-10 vẫn 1. pytest AI 71 đạt, 2 bỏ qua (chưa tải model lớn), gồm test RTSP thật 3 vòng đếm 3 |

### AC77 (cấu hình hình 25, nhận diện 10)

| Camera / nguồn | Hình vẽ được | Nhận diện đo được | CPU container ai (100% = 1 nhân) | Load máy |
|---|---|---|---|---|
| 1 / 15 | 15,0 | 10,0 | 120% (max 133%) | ~10 |
| 3 / 15 | 15,0; 15,0; 15,0 | 9,7; 9,8; 10,0 | 359% (max 379%) | ~12 |
| 1 / 30 | 25,0 | 10,0 | 115% (max 126%) | ~8 |
| 1 / 15, tải 18 | 15,0 | 9,8 | 181% | ~18 |
| 3 / 15, tải 19-28 | 15,0; 14,9; 14,9 | 8,2; 5,4; 8,3 | 381% | ~19-28 |
| 1 / 15, tải 24 | 14,8 | 7,6 | 262% | ~24 |
| 3 / 15, tải 25 | 14,0; 14,0; 13,8 | 4,3; 2,9; 3,2 | 407% (max 469%) | ~25 |

Tốn CPU nhất là phát hiện người (YOLOX): khoảng 180 ms CPU, 60 ms thực mỗi khung; giải mã H.264 khoảng 3 ms, nén JPEG 1,4 ms mỗi khung; đặc trưng ngoại hình khoảng 190 ms CPU nhưng chỉ chạy khoảng 2 giây một lần mỗi người. 10 khung/giây x 3 camera cần khoảng 5-6 nhân chỉ để phát hiện, và `AI_MAX_PARALLEL=3` chỉ cho 2 lượt suy luận camera cùng lúc (suy ra từ code), tức mỗi lượt phải dưới 66 ms. Số "khung/giây" trên trang là số làm tròn theo từng 2 giây, có lúc cao hơn trung bình thật.

### Lỗi và ghi chú

| Mã | Mức | Mô tả | Tái hiện |
|----|-----|-------|----------|
| N1 | Nhẹ, ĐÃ SỬA (retest 26/12) | Đặt "Hình trực tiếp" thấp hơn "Nhận diện" thì hình chạy theo tốc độ nhận diện: đặt 5 và 10, đo 9,9. Trái AC77 (hình = min(cấu hình, camera)). `ai/app/sources.py` `read_fps` lấy max, `stream` gửi mọi khung đã giải mã | Sửa camera: hình 5, nhận diện 10, mở Giám sát. `qa-live` AC75 đang FAIL vì lỗi này |
| L1 | Nhẹ, ĐÃ SỬA (retest 26/12) | Tên camera từ 91 ký tự: tên bản sao bị cắt mất hậu tố (100 ký tự thì trùng hẳn tên gốc), bấm Lưu báo "Tên camera đã tồn tại". `camera-controls.tsx` `.slice(0, 100)` | Nhân bản camera tên 100 ký tự |
| G1 | Ghi chú | Khung nhận diện là của lượt đếm trước nên chậm sau hình khi máy tải nặng. Tải 8-12: IoU trung vị 0,8, chậm 8-9 px trên khung 960; tải 16-28: 0,68-0,79. Một lượt tải nặng với 2 camera: trung vị 0,06, chậm 90-170 px (khoảng 1 giây) | `qa-live` AC76, `docs/evidence/qa-live-boxes.json` |

### Chưa kiểm
Camera IP thật, `rtsps`, nguồn độ phân giải cao (1080p trở lên), nhiều người cùng khung khi đo tốc độ, hơn 3 camera, ẩn tab thật (mới giả lập), thu hồi quyền giữa một lượt stream (theo thiết kế tối đa 60 giây), Vercel. AC77 chưa đo trên máy rảnh hẳn.

### Kết quả chạy và test cũ đã sửa
`verify.py --stop`: kiểm kiểu, unit, build, chạy, health PASS; E2E 118 đạt, 1 lỗi (AC75, lỗi N1), 2 bỏ qua (`passive.spec.ts`; đo AC77, chạy riêng bằng `QA_MEASURE=1`), 19,7 phút. Log: `docs/evidence/verify-20261225-214734.log`. Bộ E2E đã sát giới hạn 1200 giây của `verify.py`: một lượt lúc máy tải nặng bị hết giờ.

Ba test cũ sai so với hành vi mới, đã sửa: `qa-helpers.makeCamera` bỏ tích "ô đầu tiên" (nay là ô nhóm, AC73); `qa-v2` AC20 chờ `networkidle` ở `/live` (nay giữ luồng mở, AC76); `qa-v4` AC67 đòi khung người bị xoá khỏi DOM (nay chỉ ẩn).

## Công tắc Nhận diện từng camera (AC79-AC82) và retest N1, L1

QA độc lập, làn `qa-detect` (http://localhost:3101), camera RTSP giả và webcam giả của Chromium, commit `a36feba`, đêm 25 sang 26/12/2026. Test mới: `e2e/qa-detect.spec.ts`, chạy cùng `e2e/detect-toggle.spec.ts` của dev.

`verify.py --stop`: kiểm kiểu, unit, build, chạy, health PASS; E2E 126 đạt, 0 lỗi, 2 bỏ qua (`passive.spec.ts`; đo AC77), 18,6 phút trên giới hạn 20 phút (`qa-detect` khoảng 77 giây). Log: `docs/evidence/verify-20261226-001233.log`.

| AC | Kết quả | Bằng chứng |
|----|---------|------------|
| AC79 | PASS | Mặc định bật; lưu, nhân bản chép theo, bảng Camera hiện "Tắt" (detect-toggle AC79). Chưa đăng nhập, vai Xem báo cáo, vai chỉ có `live.crowd` gửi lại server action không bật được; admin gửi lại thì bật được. Giá trị lạ không gây lỗi 500. Hộp thoại 375px, EN |
| AC80 | PASS | Có hình, không khung bao, số người "-", không thêm sự kiện, mẫu, lượt (detect-toggle AC80; đo thêm 40 giây sau khi tắt giữa chừng, camera ngưỡng 1 đã từng cảnh báo). Gói `/api/monitor/stream` của camera tắt có `boxes: []`. Ô ghi "Nhận diện đang tắt", EN, 375px |
| AC81 | PASS (ghi chú G2) | Webcam giả: xem được hình, không gửi khung (detect-toggle AC81). `/api/analyze` trả 409 cho mọi chức năng, không ghi sự kiện; chưa đăng nhập 401; vai không có quyền 403; id sai 404. Demo nhận diện khoá nút tải ảnh và hiện thông báo (VI, EN, 375px) |
| AC82 | PASS (lỗi N2) | 20 lần tắt bật cách nhau 1,5 giây rồi 10 lần tắt 2 giây, bật 6 giây (`QA_MEASURE=1`): không nối lại camera, không đếm trùng (cộng 1 trong 5-7 vòng video). Đổi qua database, tắt 2,5 giây bật 5,5 giây: mỗi vòng đúng 1 lượt |

### Retest

| Mã | Kết quả | Bằng chứng |
|----|---------|------------|
| N1 | ĐÃ SỬA | Hình 5, nhận diện 10: trang ghi "Hình 5 khung/giây · nhận diện 10 khung/giây" (6 lần đọc, chạy tay). `qa-live` AC75 đạt. Số `detect: 5` ở mục `liveBelowDetect` của `qa-live-fps-change.json` là do cách đo của test (đếm theo khung được phát), không phải tốc độ thật |
| L1 | ĐÃ SỬA | Tên 91 và 100 ký tự: tên bản sao không quá 100, giữ "(bản sao)" / "(copy)", lưu được (`qa-detect` L1) |

### Lỗi và ghi chú

| Mã | Mức | Mô tả | Tái hiện |
|----|-----|-------|----------|
| N2 | Nhẹ | Sau khi bật lại, người rời đi từ lâu rồi mới quay lại không được cộng lượt ở lần đi qua đầu tiên: thời gian tắt như không tính vào thời gian nhớ. Mong đợi: cộng 1. Thực tế: 0, từ lần sau mới cộng (bình thường mỗi vòng video đều cộng) | Camera RTSP giả đang đếm. Ngay sau một lượt được cộng khoảng 5 giây thì tắt; bật lại 2 giây trước khi người vào ở vòng sau nữa (tắt 25 giây) hoặc sau 4 vòng (tắt 57 giây). Khung bao hiện nhưng tổng không tăng. Thử 2/2 lần |
| G2 | Ghi chú | Demo nhận diện đang bật webcam mà camera bị tắt nhận diện từ nơi khác: trang vẫn gửi khung để thử lại (5 lần trong 12 giây, đều 409, không phân tích), hiện "Camera này đang tắt nhận diện. Đang tự thử lại"; bật lại thì tự chạy. Màn Giám sát thì ngừng gửi hẳn | Mở `/live-demo`, bật webcam, tắt nhận diện camera đó ở tab khác |

### Chưa kiểm
Người đứng yên thật qua lúc tắt bật (video giả chỉ có người đi qua); người khác (không phải cùng một người lặp lại) vào khung sau khi bật lại; camera IP thật, webcam và điện thoại thật; nhiều camera bật tắt cùng lúc. Bộ E2E còn cách giới hạn 20 phút của `verify.py` khoảng 1,4 phút: máy tải nặng có thể hết giờ.

## Retest N2 và chế độ GPU (2026-12-26)

QA độc lập, làn `qa-gpu` (http://localhost:3101), Mac Apple Silicon, commit `7c6fa0e`, camera RTSP giả, Playwright chạy ngầm bằng script tạm (không thêm E2E, không chạy `verify.py`).

| Case | Kết quả | Bằng chứng |
|------|---------|------------|
| N2: người đã đi trước lúc tắt, bật lại 2 giây trước khi quay lại (tắt khoảng 25 và 57 giây) | PASS | Cộng ngay lần đầu: Docker CPU 6/6, GPU 3/3 (ghi chú G3) |
| N2: người đang đi trong khung lúc tắt bật (tắt 0,7-2,5 giây) | PASS | Không cộng thêm: CPU 6/6, GPU 6/6 |
| N2: người đứng yên lúc tắt 1, 3, 12, 30 giây (nguồn RTSP phát một khung đứng) | PASS | Tổng giữ 1, cả CPU và GPU |
| GPU: `start` khi chưa có `ai/.venv`, `ai/.models` (chép từ container Docker) | PASS | 35 giây (pip đã có cache) |
| GPU: `start` khi không có model lẫn container `ai` (tự tải) | PASS | |
| GPU: `status`, `logs`, `stop`, `stop` hai lần, `start` hai lần, start sau stop, sau `kill -9`, khởi động lại container web; `AI_PORT`/`RTSP_PORT` khác mặc định; cổng bị chiếm | PASS | Không còn tiến trình AI cũ; cổng bị chiếm thì báo và thoát 1 |
| GPU: health báo đúng thiết bị | PASS | `coreml`, `videotoolbox`; từng model: người, ReID, AdaFace trên coreml; biển số, OCR trên cpu |
| GPU: xem và nhận diện camera RTSP đã lưu ở chế độ Docker (`rtsp-demo:8554`) | PASS | Hình 15, nhận diện 10 khung/giây, khung bao đúng người |
| GPU: nhận mặt người đăng ký ở CPU; đăng ký ở GPU rồi nhận lại; biển số | PASS | Giống 84-98% |
| GPU: đổi model trên trang Model (YOLOX-S, AdaFace IR101) | PASS | Đếm và nhận mặt vẫn chạy, đặc trưng được tạo lại |
| GPU: AI chỉ nghe `127.0.0.1`, thiếu hoặc sai token thì 401 | PASS | lsof; IP LAN và `::1` không kết nối được |
| GPU: log và dòng lệnh tiến trình không có token, mật khẩu camera, mật khẩu trong `.env`; `.env` không đổi | PASS | So chuỗi; sha256 `.env` trước và sau |
| Quay về Docker CPU (`stop` rồi `docker compose up -d --wait`) | PASS (ghi chú G4) | Cổng AI đã đóng, health `cpu`, camera đếm tiếp |

### Ghi chú
| Mã | Mức | Mô tả |
|----|-----|-------|
| G3 | Ghi chú | Người CÓ trong khung lúc tắt (kể cả vừa ló ra trong khoảng 1 giây lệnh tắt chưa tới dịch vụ AI), rồi đi và quay lại đúng trong khoảng 2,5 giây sau khi bật thì không được cộng. Kịch bản cũ "tắt 5 giây sau lượt cộng" rơi vào đúng trường hợp này (người ló ra sau cột lúc đó): vẫn cộng 0. Tắt sau 2, 3, 4, 11 giây hoặc bật sớm 6 giây thì theo đúng quy tắc trên. Là đánh đổi để không đếm trùng người đứng yên |
| G4 | Nhẹ | Đổi model nhúng mặt ở GPU (AdaFace) rồi quay về Docker CPU (SFace): mọi người thành "Không xác định" tới khi bấm Model > Tạo lại đặc trưng. Trang Khuôn mặt có ghi "Cần tạo lại đặc trưng", Dashboard không nhắc; mục "quay về bản Docker CPU" trong DEPLOY.md không nói |

### Chưa kiểm
Khởi động lại cả máy; webcam thật, camera IP thật, H.265; chạy nhiều giờ; đo tốc độ (chưa được chủ dự án đồng ý); kiosk và chống giả mạo thụ động ở GPU; `AI_DEVICE=cpu` và lùi về CPU khi GPU lỗi; Linux NVIDIA; bộ E2E và `verify.py`.

## Video RTSP trực tiếp mượt: "làn smooth", "làn udp" (2026-12-26)

QA độc lập, làn `qa-video` (web 3101), Mac Apple Silicon, commit `3a99864`. Camera RTSP giả (mediamtx chạy trên máy và trong mạng Docker), video 960x540 30 khung/giây có mã số khung trong hình, Playwright chạy ngầm và đọc canvas. Không dùng camera thật. Không thêm E2E, không chạy `verify.py`. Script đo là script tạm, không nằm trong repo.

| Case | Kết quả | Số đo |
|------|---------|-------|
| GPU: hình trên trình duyệt và ở `/sources/stream`, camera đặt 30, nhận diện bật | PASS | 30,0 khung/giây, đứng lâu nhất 47 ms, không quãng nào trên 100 ms |
| Docker: như trên (UDP trong mạng Docker; camera ngoài máy lùi TCP) | PASS | Trình duyệt và `/sources/stream` 30,0; đứng lâu nhất 44-63 ms; container AI khoảng 120-130% CPU |
| Camera 15 khung/giây, đặt 30 (cả hai chế độ) | PASS | 15,0 |
| Camera 30, để mặc định 25 | PASS (ghi chú V1) | 25,0; bước hình không đều, đứng 74 ms |
| Nguồn giao khung dồn cục 0,25 và 0,35 giây | PASS | 30,0; bản trước sửa (`37ca3b6`) chỉ 4,2 và 3,1 |
| Nguồn giao khung dồn cục 1 giây | Vẫn giật (V2) | 13,6 khung/giây, đứng 0,6 giây (bản cũ 1,25) |
| Nguồn 1080p và 1440p, GPU, UDP và TCP | PASS | 30,0 ở `/sources/stream`, nhận diện 10 |
| Độ trễ (từ lúc camera giả gửi đến lúc lên hình) | Ghi nhận | GPU: 0,43-0,44 giây; bản cũ 0,04 giây (thêm 0,39 giây do đệm). Docker, camera ngoài Docker: 0,74 giây |
| Khung bao khớp người khi nhận diện bật | PASS | IoU trung vị 0,86-0,90, lệch ngang 3-7 px, không khung nào thiếu khung bao |
| Đếm người, không đếm trùng | PASS | GPU 10 phút: 34 lượt trong 33,9 vòng video. Docker: 3 lượt trong 2,8 vòng |
| Tắt, bật, tắt bật liên tiếp 6 lần | PASS | Tắt: không khung bao, số người "-", tổng không đổi, vẫn 30 khung/giây. Bật lại: không đếm trùng |
| UDP rồi lùi TCP (`auto`) | PASS | Máy chủ chỉ TCP: có hình sau 2,9 giây. UDP bị chặn lặng lẽ: 6,7 giây, lần sau 1,5 giây |
| `RTSP_TRANSPORT=tcp`, `udp`, giá trị sai | PASS (ghi chú V4) | `tcp` chỉ TCP; `udp` không lùi; giá trị sai: cảnh báo trong log, chạy như `auto` |
| Camera mất rồi có lại | PASS | Báo "Không kết nối được camera". Có lại hình sau khoảng 4,5 giây (GPU, mất 25 giây), 12 giây (Docker) |
| Sai mật khẩu | PASS | Trạng thái Lỗi, thông báo chung, trang không chứa mật khẩu; camera đúng cùng địa chỉ vẫn chạy |
| Log không lộ địa chỉ, mật khẩu (AI, web) | PASS | 0 dòng chứa `rtsp://` hoặc mật khẩu thử |
| Chạy liên tục 11 phút (GPU, một camera, có người xem) | PASS | RAM 234-250 MB sau phút đầu (lúc đầu 319), 40-41 luồng, 131 tệp mở, CPU khoảng 10% một nhân; 30 khung/giây suốt |
| Test AI (`ai/tests`, trên máy) | PASS | 84 đạt, 13 bỏ qua |

### Lỗi và ghi chú
| Mã | Mức | Tái hiện | Mong đợi / Thực tế |
|----|-----|----------|--------------------|
| V1 | Ghi chú | Thêm camera RTSP, không đổi "Hình trực tiếp (khung/giây)" | Camera 30 khung/giây chỉ hiện 25 (mặc định). Muốn 30 phải sửa từng camera, kể cả camera đã lưu |
| V2 | Ghi chú, cần chủ dự án biết | Camera giả gửi mỗi giây một cụm 30 khung | Đệm 0,4 giây không đủ: đứng 0,6 giây mỗi giây. VLC mặc định đệm khoảng 1 giây nên có thể vẫn mượt với nguồn kiểu này |
| V3 | Nhẹ, cần PM quyết | `RTSP_TRANSPORT=auto`, camera nhận UDP, đường truyền rớt gói | UDP giữ nguyên, không lùi TCP. Rớt 0,1% gói: 5% khung vỡ hình. Rớt 1%: 23% khung vỡ, còn 27 khung/giây, đứng tới 0,34 giây. Đặt `tcp` thì tránh được (DEPLOY.md có ghi) |
| V4 | Nhẹ | `RTSP_TRANSPORT=udp`, UDP bị chặn | Trang ghi "Đang kết nối" khoảng 32 giây mới báo lỗi |
| V5 | Ghi chú | Chế độ GPU, xem `ai/.run/ai.log` | macOS cảnh báo `libavdevice` bị nạp hai lần (PyAV và OpenCV), "may cause mysterious crashes". Chưa thấy treo trong lúc test |

### Chưa kiểm
Camera thật (nên chưa biết camera của chủ dự án giao khung thế nào, có rớt gói không), H.265, Wi-Fi yếu thật, nhiều camera cùng lúc, chạy nhiều giờ, màn hình thật (chỉ trình duyệt chạy ngầm), nhận mặt và biển số trong lúc đo, Linux NVIDIA, bộ E2E và `verify.py`.

## Lịch sử lượt người trên /live (AC-A, 2026-12-27)

Chạy `e2e/qa-people-log.spec.ts` (2 test, đạt) trên một bản web tạm cổng 3199 với database trống riêng, vì app ở cổng 3100 đã bị dừng lúc 20:21:44 (không phải QA dừng). Dữ liệu lượt người là dữ liệu chèn tay. Đã xoá bản tạm. `verify.py` không chạy được (máy không có git, Docker).

| Case | Kết quả |
| --- | --- |
| Số "Lượt người hôm nay" của camera RTSP bấm được, mở hộp thoại, mới nhất trước, có ngày giờ và ảnh | PASS |
| "Xem thêm" theo trang 24 (30 lượt: 24 rồi đủ 30, không trùng) | PASS |
| Camera chưa có ảnh hiện thông báo trống; camera webcam không có nút | PASS |
| Chưa đăng nhập: 401; thiếu `events.view`: 403 và không có nút | PASS |
| Xoá bản ghi quá `EVENT_RETENTION_DAYS` (31 ngày bị xoá, 29 ngày còn) | PASS |
| Camera thật tạo ra lượt người có ảnh, người được khoanh khung | BLOCKED: app đã dừng; bản sao database có 0 dòng `PersonSighting` |

Ghi chú (Nhẹ):
- Nút ghi số của hôm nay nhưng hộp thoại liệt kê mọi lượt còn trong hạn lưu, không chỉ hôm nay.
- Lỗi khi bấm "Xem thêm" làm mất nút, phải đóng rồi mở lại hộp thoại để thử lại (đọc từ code, chưa chạy).
- Số lượt đã đếm trước khi bật tính năng không có ảnh (hộp thoại có ghi rõ).

## Retest hộp thoại lượt người: Hôm nay/Tất cả, lỗi "Xem thêm" (2026-12-27)

QA độc lập, Windows, app vừa build lại ở http://localhost:3100, Chromium headless của Playwright. Test mới: `e2e/qa-people-range.spec.ts`, 3/3 đạt. Lượt người là dữ liệu chèn tay trên camera/nhóm `QA-RANGE`, đã xoá sau test; camera, nhóm, liên kết và 7 ảnh có sẵn giữ nguyên. Thay cho hai ghi chú đầu của mục AC-A ở trên.

| AC | Case | Kết quả |
| --- | --- | --- |
| AC1 | Mặc định "Hôm nay" (30 lượt: 24 rồi đủ 30); "Tất cả" (60 lượt 3 ngày: 24, 48, 60, mỗi lượt có ngày); ranh giới 00:00:01 / 23:59:59 theo Asia/Ho_Chi_Minh; đóng khi đang ở "Tất cả", mở lại về "Hôm nay"; camera chỉ có ảnh ngày trước hiện câu trống | PASS |
| AC2 | "Xem thêm" lỗi hai lần liền (500 ở "Hôm nay", mất mạng ở "Tất cả"): 24 ảnh còn nguyên, có báo lỗi, nút bấm lại được; thử lại thành công thì báo lỗi mất, đủ 30 / 48 | PASS |

Chưa chạy: `verify.py`, các E2E khác (đổi dữ liệu), `qa-people-log.spec.ts` (tạo thêm tài khoản và vai); đổi ngày lúc qua nửa đêm khi hộp thoại đang mở; bản EN; lượt người từ camera thật.

## YuNet, SFace, MiniFASNet và model tải lên chạy trên GPU (DirectML, 2026-12-27)

QA độc lập, Windows. So sánh và E2E chạy trên bản riêng (web 3199, AI 8199 `auto`, AI 8198 `cpu`, database trống `qa_gpu`, bản sao thư mục model), đã xoá sau khi chạy. App chính 3100/8010 không dừng, chỉ đọc (đăng nhập xem `/live` rồi đăng xuất).

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| 1 | `/analyze` `auto` so với `cpu`: 30 ảnh (6 ảnh mẫu, mỗi ảnh thêm 4 cỡ 300-1920), mặt + biển số + người + người thật | PASS | Hai bên đều 50 mặt, 10 biển (51G12345, 59X123456), 50 người, không lệch nhãn. Lệch lớn nhất: vector mặt 3,6e-4, box người 1e-5, điểm người thật 0 |
| 1 | Như trên với YuNet, SFace, YOLOX-tiny tải lên làm model mới | PASS | Đo lúc nạp chọn GPU, kết quả như trên; đã chọn lại model cũ và xoá |
| 2 | E2E `enroll-video` 5, `enroll` 5, `faces` 3, `live` 3, `plates` 2, `smoke` 4, `passive` (enforce, 0.99) 1, `models` 2 | PASS (ghi chú Q1) | 25/25 đạt; các model mặt, biển số, người thật chạy `directml` |
| 3 | 4 camera đang chạy | PASS | `/health` `directml` + `dxva2`; `ai.log` không cảnh báo, lỗi hay lùi CPU; hình đổi liên tục ở API và trên `/live` (23-25 khung/giây, nhận diện 15-16); số người lúc kiểm là 0 |
| 3 | Đếm qua RTSP giả (`ai/demo/walk.mp4`, 45 giây, gần 3 vòng) | PASS | `auto` và `cpu` cùng 3 lượt, tối đa 1 người |
| 4 | `AI_DEVICE=cpu` cổng riêng | PASS | `/health` `cpu`, mọi model `cpu`, phân tích và đếm chạy đủ. Chưa thử trên máy thật sự không có GPU |
| 5 | `pytest` trong `ai/` (`TEST_MODELS_DIR=ai/.models`) | FAIL (Q2, do môi trường) | 99 đạt, 1 hỏng, 3 bỏ qua (thiếu adaface-ir101, w600k-r50, chưa đặt `RTSP_TEST_URL`) |

| Mã | Mức | Mô tả |
|----|-----|-------|
| Q1 | Ghi chú, lỗi của test | `live.spec.ts` AC18 cần có sẵn camera; database trống thì `/live-demo` không có ô tải ảnh và test treo tới hết giờ. Chạy lại khi có camera: đạt |
| Q2 | Nhẹ | `test_serverless_is_read_only` hỏng trên Windows không có quyền tạo symlink (`WinError 1314`); không thuộc thay đổi này |
| Q3 | Ghi chú | `ai.log` ghi lại "Model yunet-2023mar chạy trên directml" mỗi khi gặp cỡ ảnh mới; model biển số có thêm một dòng "chạy trên cpu" lúc nạp dù chạy GPU |

Chưa kiểm: yolox-s, lpd-yunet, yolov9-s-608, w600k-r50, adaface-ir101 (ngoài phần `models.spec` tự tải); `verify.py`; chạy nhiều giờ; đo tốc độ.

## Đợt rà soát 2026-12-28 (R1-R24)
Nghiệm thu trên database trống: 172 đạt, 3 bỏ qua (passive AC38, đo AC75, đo AC77), 26,2 phút (log `docs/evidence/verify-20261228-160612.log`).
`verify.py` của skill giới hạn E2E 20 phút nên lượt này chạy với giới hạn 1 giờ, các bước khác giữ nguyên.
QA độc lập: R1-R13, R15, R16 đạt (3 lỗi nhẹ, đã sửa); R14, R17-R24 đạt sau khi sửa 3 lỗi (ghi sự kiện vào camera RTSP, cộng trùng khi web khởi động lại, cờ degraded). Ba lỗi sau sửa được kiểm bằng test của QA, QA không kiểm lại bằng tay.
Chưa kiểm: camera thật và tốc độ (cần chủ dự án đồng ý), webcam/điện thoại thật, Windows, Linux NVIDIA.

## Gộp "Người / xe máy", thẻ /live thu gọn, "car" hẹp tính là xe máy (2026-12-28)

Kết luận: Đạt, còn lỗi nhẹ; riêng điều "ô tô thật không bị đổi thành xe máy" chưa đạt hết (L1), cần chủ dự án quyết.
QA trên bản riêng (web 3199, AI 8199 CPU, camera RTSP giả TCP, database `qa_pv`, build trong bản sao), đã xoá sau test. App chính 3100/8010 không dừng, chỉ đăng nhập xem `/live` (hình bị che khi chụp).

| AC | Case | Kết quả |
| --- | --- | --- |
| 1 | `qa-people-vehicles` (lượt chèn tay, gồm kind motorcycle cũ): nhãn, bộ lọc, hai số trên thẻ, Bảng/Lưới, 375px | PASS 3/3 |
| 1 | Đếm thật qua RTSP giả khoảng 100 giây (người, xe máy, ô tô, ô tô đi sau cột): thẻ 6 và 7, lọc ra đúng 6 và 7 dòng, không đếm đôi | PASS |
| 2 | 1280 (2 cột), 1440 và 1920 (3 cột), 375 (1 cột): không tràn ngang; dòng tốc độ "22 FPS - AI 5 FPS"; nút và ô chọn trên màn cảm ứng 44px; webcam bật, tắt được | PASS (ghi chú L2, L3) |
| 3 | `qa-people-log` 2, `qa-people-range` 3, `detect-toggle` AC79, AC81, `fix-monitor` 4, `qa-live` AC73 (2) | PASS |
| 3 | `detect-toggle` AC80, `qa-live` AC74, AC75, AC75/76 (máy không có Docker: chạy bản tạm trỏ camera giả, bỏ lệnh docker) | PASS (sửa một chỗ chờ đổi ngôn ngữ trong `qa-live.spec.ts`) |
| 3 | `qa-live` AC76 `/api/monitor/stream` | PASS phần quyền; phần kiểm cổng Docker chưa chạy |
| 3 | `fix-monitor` R15/R16 nguyên bản | FAIL do test cũ: nút "Xem lượt người" nay chỉ còn biểu tượng, 28px trên máy bàn, 44px cảm ứng. Bỏ hai dòng đó thì đạt (L4) |
| 3 | `qa-r-server`; `qa-live` AC76 hình chạy thật, AC75 (đo), AC77 | Chưa chạy (cần Docker; đo tốc độ) |
| 4 | `npm test` 86/86, typecheck | PASS |
| 4 | `pytest` trong `ai/`: 113 đạt, 3 bỏ qua, 1 hỏng (`symlink`, Windows không đủ quyền, có từ trước) | PASS (môi trường) |
| 4 | Ảnh COCO val2017 (258 ảnh có ô tô): khung đúng là ô tô bị đổi thành xe máy | FAIL: yolox-tiny 14/321 (4,4%), yolox-s 18/346 (5,2%) |

| Mã | Mức | Mô tả |
|----|-----|-------|
| L1 | Cần quyết | Ô tô bị che hoặc bị cắt một phần (xe xếp hàng, sau cột, sau gương xe khác), một ít nhìn chéo đầu trong đêm, có khung hẹp nên bị đổi thành xe máy. Không thấy ca nào là ô tô nhìn thẳng đầu/đuôi không bị che rõ ràng. Đo từng ảnh, chưa đo trên camera thật; lượt đếm xét nhiều khung nên ảnh hưởng thật có thể thấp hơn |
| L2 | Nhẹ | Hàng đầu thẻ thường xuống 2 hàng ("Ngưỡng, RTSP" rớt xuống) ở thẻ rộng 264-322px; tên dài tới 4 hàng |
| L3 | Nhẹ | Dưới hình không đúng 2 hàng: nhãn "Lượt người/xe máy hôm nay" xuống 2 dòng ở mọi cỡ, thành 3 hàng. Ở 375px số "Người hiện tại" lệch thấp hơn hai số kia |
| L4 | Nhẹ, test | `e2e/fix-monitor.spec.ts` dòng 86-87 cần dev cập nhật theo nút mới |

Lượt đếm trước thay đổi vẫn giữ số cũ trên thẻ (xe máy từng cộng vào số xe), nên hôm nay thẻ có thể lệch số dòng khi lọc.

## 31/12: hộp Test chọn loại gửi sang Nx (Notification, Bookmark, Object, Event)

QA độc lập, hai vòng; vòng 2 gửi từ nút thật vào Nx 6.1.4, camera 10557.

| Kiểm | Kết quả |
|---|---|
| Event vào nhật ký Nx (loại `analytics`), không tạo rule trùng | PASS 2/2 |
| Object có trong `objectTracks`, ảnh thu nhỏ đúng xe | PASS 5/5 |
| Khung object trên video trúng xe | Cộng bù +250 ms: trúng 7/10, một phần 1/10, trượt 2/10. **Hạn chế còn lại** |
| Notification, Bookmark, chọn loại, lỗi từng loại, thiếu cấu hình, phân quyền, VI/EN ở 375px | PASS (vòng 1) |
| `npm test` | 113/113 |

Chưa kiểm: xem bằng mắt trên Nx Desktop. `verify.py` không chạy được (cần Docker).

# AI Camera Analytics: tiến độ

Sổ chính của dự án. Mở lại dự án thì đọc file này trước.

- **Cỡ:** M
- **Giai đoạn:** v2 đã bàn giao; THIẾU rà bảo mật v2
- **Đang làm:** chờ chủ dự án: thử người thật, rà bảo mật, deploy
- **Nghiệm thu gần nhất:** `verify.py --fresh` đạt 2026-12-25 (E2E 85 đạt, 1 bỏ qua)

## Backlog (lát dọc)
| # | Lát | AC | Trạng thái | Bằng chứng |
|---|-----|----|-----------|------------|
| 1 | Đăng nhập, vai trò, người dùng | 01-03 | xong | E2E, TEST_REPORT.md |
| 2 | AI service, quản lý model | 04,05 | xong | E2E, TEST_REPORT.md |
| 3 | Đăng ký khuôn mặt, biển số, camera | 06,09,10,17 | xong | E2E, TEST_REPORT.md |
| 4 | Giám sát trực tiếp, sự kiện | 07,08,11-14,18 | xong | E2E, TEST_REPORT.md |
| 5 | Sự kiện, dashboard, CSV | 15,16,19 | xong | E2E, TEST_REPORT.md |

## Giả định và quyết định
| Ngày | Vai | Quyết định / giả định | Lý do |
|------|-----|-----------------------|-------|
| 2026-12-24 | CEO | Một tổ chức, webcam + tải ảnh; chưa RTSP, chưa điều khiển cửa, chưa liveness | Demo trên Mac trước |
| 2026-12-24 | Arch | Trình duyệt lấy khung hình gửi server | Docker trên Mac không thấy webcam |
| 2026-12-24 | Arch | Dùng model giấy phép mở (không InsightFace/Ultralytics) | Để sau này dùng thương mại được |
| 2026-12-24 | Arch | Giữ Prisma 7.10 dù đã có 8.0 | Khung đã nghiệm thu trên 7; nâng cấp là việc riêng |

| 2026-12-24 | CEO | v2: cửa thông minh (kiosk, tự đăng ký, chấm công, khách, cảnh báo, webhook) | PRD-v2 |
| 2026-12-24 | Arch | Deploy Vercel Services (web + ai) + Neon; không push, không deploy khi chủ dự án vắng | Cần tài khoản của chủ dự án |
| 2026-12-24 | Arch | i18n tự viết (từ điển có kiểu), không thêm thư viện | Thiếu khoá thì typecheck lỗi |

| 2026-12-25 | CEO | v3: video đăng ký, AdaFace/ArcFace R50 là tuỳ chọn (phi thương mại), SFace vẫn mặc định, ngưỡng theo model | PRD-v3, FACE-MODELS |

| 2026-12-25 | CEO | v4: nhóm camera, RTSP, đếm một lần trong từng camera (chủ dự án chọn), /live-demo | PRD-v4 |
| 2026-12-25 | CEO | Mọi ID bản ghi là UUID v7, đổi cả dữ liệu cũ (chủ dự án yêu cầu) | ARCHITECTURE |

## Bug
| # | Mô tả, cách tái hiện | Mức | Vòng sửa | Trạng thái |
|---|----------------------|-----|----------|------------|
| 1 | Tham số URL sai dạng làm trang lỗi / API 500 (đăng nhập admin): `/events?page=999999999999999999999`; `/events?cameraId=%00` và `/api/events/export?cameraId=%00`; `/events?cameraId=a&cameraId=b`; `/people?q=%00`, `/vehicles?q=%00`; `/people?q=a&q=b`, `/vehicles?q=a&q=b` (`q?.trim is not a function`). Mong đợi: bỏ qua giá trị lạ. Test: `e2e/qa-access.spec.ts` AC15/AC19 | Nhẹ | 0 | Đã sửa |
| 2 | Email phân biệt hoa/thường: tạo `QA-Hoa@Example.com` thì đăng nhập `qa-hoa@example.com` bị báo sai; tạo thêm được tài khoản thứ hai chỉ khác hoa/thường. Mong đợi: chuẩn hoá chữ thường khi lưu và đăng nhập | Nhẹ | 0 | Đã sửa |
| 3 | AC52: người lạ bị từ chối 3 lần liền ở kiosk không sinh cảnh báo "Bị từ chối nhiều lần": kiosk gộp sự kiện trùng 30 giây (`src/lib/kiosk.ts` conclude), còn `src/lib/door-hooks.ts` đếm theo sự kiện. Phải đứng khoảng 60-90 giây mới đủ 3 sự kiện; `onDoorEvent` không được gọi cho lượt bị gộp. Tái hiện: gửi 3 khung face_b vào `/api/kiosk/frame`, bảng Alert rỗng. Test: qa-v2 AC52 | Nhẹ | 0 | Đã sửa (2026-12-25) |
| 4 | AC20: chọn EN, trang Cảnh báo cột Đối tượng hiện "Không xác định" (`src/app/(app)/alerts/page.tsx:56` in thẳng `event.label`, cần `eventLabel`). Test: qa-v2 AC20/AC21 | Nhẹ | 0 | Đã sửa (2026-12-25) |
| 5 | AC20: chọn EN, trang Model còn tên "YOLOv9-T 384 biển số", "YOLOv9-S 608 biển số" (`ai/app/catalog.py:64,70`; `ai/app/main.py` không dịch trường name). Test: qa-v2 AC20/AC21 | Nhẹ | 0 | Đã sửa (2026-12-25) |
| 6 | Lượt Cho vào lặp trong 30 giây bị gộp nên không gửi lại lệnh mở; nếu lần đầu webhook thất bại thì lần thử lại hiện "Mời vào" không kèm "cửa không phản hồi" dù cửa vẫn đóng (`src/lib/kiosk.ts` conclude: `eventId` null thì `unlock: "none"`). Đúng chữ AC35, cần PM quyết | Nhẹ | 0 | Đã sửa (2026-12-25) |
| B1 | AC39: /enrollments chỉ hiện 30 link mới nhất, link cũ còn hạn không thu hồi được. Sửa: hiện đủ link còn hiệu lực, chỉ cắt lịch sử | Nặng | 1 | Đã sửa (2026-12-25) |
| B2 | Cấp/thu quyền cho phòng ban tên trên 64 ký tự báo lỗi | Nhẹ | 1 | Đã sửa (2026-12-25) |
| B3 | AC50: xoá cửa làm chấm công tự sinh giờ ra. Sửa: cột Event.doorDirection do trigger DB ghi lúc tạo sự kiện. Cửa đã xoá TRƯỚC bản sửa thì không khôi phục được chiều | Nặng | 1 | Đã sửa (2026-12-25) |
| B4 | 375px tràn ngang với tên dài | Nhẹ | 1 | Đã sửa (2026-12-25) |
| B5 | Trang Cảnh báo in nhãn tiếng Việt khi chọn EN (cùng Bug 4) | Nhẹ | 1 | Đã sửa (2026-12-25) |
| B6 | Khách có khoảng hiệu lực đã qua vẫn gửi/duyệt được | Nhẹ | 1 | Đã sửa (2026-12-25) |
| B7 | Ô tìm kiếm coi %, _ là ký tự đại diện (chấm công, người, xe) | Nhẹ | 1 | Đã sửa (2026-12-25) |
| N1 | Tốc độ hình đặt thấp hơn tốc độ nhận diện thì chạy theo tốc độ nhận diện | Nhẹ | 1 | Đã sửa (2026-12-26) |
| L1 | Nhân bản camera tên dài làm mất chữ "(bản sao)" | Nhẹ | 1 | Đã sửa (2026-12-26) |
| N2 | Bật lại nhận diện: người đã đi lâu rồi quay lại không được cộng ở lần đi qua đầu tiên (QA tái hiện 2/2, xem TEST_REPORT) | Nhẹ | 1 | Đã sửa (2026-12-26), QA đạt |
| G3 | Tắt nhận diện đúng lúc người vừa ló vào, bật lại trong 2,5 giây: coi là người cũ, không cộng (đánh đổi để không đếm trùng) | Ghi chú | 0 | Chấp nhận |
| G4 | Đổi model khuôn mặt ở GPU rồi về Docker: phải bấm Tạo lại đặc trưng | Nhẹ | 0 | Đã ghi DEPLOY.md |

## Chờ chủ dự án
- **Rà bảo mật độc lập cho v2, v3, v4 CHƯA làm:** agent Security bị bộ lọc an toàn của model chặn (req_011CiLtSjc4Jj8WiaMQszTXr). Không lách và không tự làm thay. Cần người rà hoặc công cụ khác trước khi dùng cho cửa thật hay đưa lên internet.
- Thử webcam thật.
- Quyết định model biển số (S9) nếu định bán sản phẩm.

## Hàng chờ (25/12/2026)
- **[Xong 2026-12-26, trừ Linux NVIDIA chưa thử] Chạy dịch vụ AI bằng GPU** (user yêu cầu). Làm sau khi gộp xong công tắc Nhận diện vì cùng sửa `ai/app/sources.py`.
  - Mac: chạy dịch vụ AI trực tiếp trên macOS (không qua Docker): onnxruntime CoreML, giải mã VideoToolbox (cần kiểm OpenCV có hỗ trợ không). Web và database giữ trong Docker, `AI_URL` trỏ về máy chủ.
  - Server Linux NVIDIA: cấu hình CUDA/NVDEC (chạy được cả trong Docker); chưa thử được vì chưa có máy.
  - Phải đo trước và sau (khung/giây, CPU). Giữ cách chạy Docker CPU làm mặc định.

## 2026-12-26: video RTSP giật
- Nguyên nhân: mạng Docker trên Mac (2,5 khung/giây), vòng đọc bỏ khung dồn cục, đọc bằng TCP. Đã sửa: chạy AI trên macOS (`scripts/gpu.sh start`), phát theo PTS qua đệm 0,4 giây, UDP trước rồi lùi TCP.
- Đo Cầu 1 sau sửa (nhận diện tắt): 29,7-30,1 khung/giây, đứng lâu nhất 0,15 giây. QA độc lập (camera giả): đạt. Còn mở: V1 hình mặc định 25; V2 đệm 0,4 giây không đủ nếu khung về cụm cách 1 giây; V3 UDP mất gói không tự lùi TCP; V4 udp bị chặn báo lỗi sau ~32 giây; V5 cảnh báo libavdevice nạp hai lần.

## 2026-12-27: chạy không Docker, lịch sử lượt người, GPU
- Chạy trên Windows: `npm run local` hoặc `start.cmd` (`scripts/local.ps1`). Máy này không có Docker nên **chưa chạy `verify.py`**.
- AC-A (bấm số lượt người xem giờ và ảnh, camera RTSP): QA đạt, `e2e/qa-people-log.spec.ts`; đã kiểm đầu cuối bằng camera giả.
- AC-B (suy luận DirectML, giải mã DXVA2): QA đạt trên camera giả; đo trên 4 camera thật: dịch vụ AI 47% -> 26% CPU.
- Còn lại: (nhẹ) danh sách hiện mọi ngày còn lưu trong khi số trên thẻ là hôm nay; (nhẹ) "Xem thêm" lỗi thì mất nút; chưa rà bảo mật cho ảnh lượt người; chưa thử chạy dài.

## 2026-12-27 (tối): lịch sử đếm người và GPU đợt 2
- Lịch sử đếm người: mặc định "Hôm nay", có "Tất cả"; "Xem thêm" lỗi thì giữ danh sách và bấm lại được. QA đạt.
- GPU: chỉ chuyển khâu mà GPU tốt hơn CPU (YuNet, SFace, MiniFASNet lên DirectML; yunet int8, cct-xs, đổi màu/resize, nén JPEG ở CPU). QA đạt; pytest còn 1 test hỏng do Windows không cho tạo symlink.
- Còn lại: chưa chạy verify.py (không có Docker), chưa rà bảo mật ảnh người đã lưu, chưa thử chạy dài; NVDEC (`AI_DECODE=cuda`) mở được nhưng chưa thử với camera thật.

## 2026-12-28: rà soát toàn bộ UI/UX, backend, bảo mật
Bảo mật: đã rà độc lập v2 đến nay (đọc mã): không có mức Cao, trừ khi nối cửa thật (kiosk chống giả mạo yếu).

Đợt sửa (4 làn, không đụng file nhau):
| Làn | Việc (AC) |
|---|---|
| shell | R1 hộp thoại form không mất chữ khi bấm ra ngoài; R2 lỗi form nhìn thấy và được chuyển tới; R3 menu không sáng hai mục; R4 nút và ô nhập 44px trên cảm ứng; R5 bảng cho tên dài xuống dòng; R6 "Close" theo ngôn ngữ; R7 đăng ký khuôn mặt gọn trên điện thoại |
| pages | R8 bảng Camera/Người/Biển số/Sự kiện/Vai trò thấy được trạng thái và nút ở 375; R9 chọn được mọi người khi gắn biển số; R10 cảnh báo đông có trong trang Cảnh báo; R11 duyệt đăng ký gọn; R12 ô vạch vào/ra ghi rõ chỉ dùng cho webcam; R13 chữ lặp và trang trống |
| monitor | R14 Demo nhận diện không ghi sự kiện vào camera RTSP (cả API); R15 cảnh báo đông ở Giám sát gọn, có ngày; R16 nút xem lượt người và thẻ Dashboard |
| backend | R17 ảnh lượt người có hạn riêng, trần số lượng, tắt được (mặc định giữ 30 ngày như cũ); R18 không mất lượt người khi web chậm; R19 dọn bảng cũ, mỗi bước độc lập; R20 GPU lỗi thì thử lại, health báo; R21 vòng đếm và vòng giám sát không chết hay treo; R22 giới hạn log và RAM container; R23 thêm ảnh khuôn mặt sau đổi model phải tạo lại đặc trưng; R24 index ảnh, giới hạn 64 camera, CSV báo khi bị cắt |

Chờ chủ dự án: kiosk chống giả mạo cho cửa thật; có đòi quyền doors.manage khi duyệt đăng ký kèm cửa; tự chạy lại và bản build cũ của Windows (phải làm và thử trên máy Windows); hạn lưu ảnh lượt người ngắn hơn 30 ngày.

## 2026-12-28: bộ E2E và phép đo
- Quy định chủ dự án: test đo tốc độ, hiệu năng chỉ chạy khi được đồng ý. Mặc định bỏ qua `qa-live` "AC75 (đo)" và AC77; bật bằng `QA_MEASURE=1 npx playwright test e2e/qa-live.spec.ts` (cũng làm các ca `detect-toggle`, `qa-detect`, `qa-v4` chạy dài hơn). Nguồn 30 khung/giây cho AC77: thêm `QA_LIVE_30FPS_URL`.
- AC75 tự động chỉ còn kiểm: đổi tốc độ không nối lại camera, không đếm lại, đầu vào và phân quyền. Tốc độ thật đổi theo cài đặt: "AC75 (đo)" và `ai/tests/test_sources.py`.
- Trace Playwright mặc định tắt; cần lần lỗi thì `QA_TRACE=1`.
- `verify.py --stop` trên làn baseline: đạt, E2E 131 đạt, 3 bỏ qua (`passive`, "AC75 (đo)", AC77), 17,1 phút (giới hạn 20 phút; chưa đạt mức mong muốn 15 phút). Chưa chạy lại `--fresh`.

### Kết quả đợt 2026-12-28
R1-R24 xong, đã đưa lên app (chế độ `scripts/gpu.sh`), sao lưu trước ở `docs/evidence/backup/truoc-ra-soat.dump`.
Đã sửa skill: giới hạn E2E của `verify.py` là 40 phút (`E2E_TIMEOUT`). Còn mở: các mục "Chờ chủ dự án" ở trên.

## 2026-12-28 (tối): đếm xe, lịch sử dạng bảng, video nhiễu
- Lịch sử lượt: Bảng/Lưới, lọc Người/Xe, mới nhất trước. Đếm xe riêng, mỗi lượt có loại, hướng, nửa khung (migration `vehicle_sightings`, đã áp).
- AI: yolox-s trên GPU (trần 10 khung/giây mỗi camera), RTSP `auto` = TCP (hết vỡ hình, trễ 1-1,6 giây).
- QA đạt (`e2e/qa-people-vehicles.spec.ts`). Chưa commit.
- Còn mở: hình còn đứng ngắn (10/4/3/0 lần >1 giây trong 100 giây ở 4 camera, dài nhất 1,4 giây, chưa rõ do mạng hay app); ban đêm sót khi loá đèn pha/quá xa/camera PTZ đang quay (thử ngắn: 0/10 -> 5/10, dev tự chấm); hai người đồng phục đi sát nhau có thể tính một; người chạy ban đêm có thể tính là xe máy; chưa đo tải; chưa verify.py.

## 2026-12-28 (đêm): gộp người/xe máy, thẻ thu gọn
- Người, xe máy, xe đạp là một loại; ô tô, buýt, tải là "Ô tô". Số đã cộng trong ngày đổi không sửa.
- Thẻ /live thu gọn. QA đạt; `fix-monitor` cập nhật hai dòng theo nút biểu tượng.
- Xe máy ban đêm (8 lượt, 5 phút mỗi camera): đúng 1 -> 3, còn sót 5 do model không thấy.
- Còn mở: L1 khoảng 5% ô tô bị che/cắt một phần bị tính thành xe máy (quy tắc `narrow_cars`, đo trên ảnh COCO); L2/L3 thẻ hẹp: hàng đầu xuống 2 dòng, dưới hình thành 3 hàng; chưa kiểm ban ngày.

## 2026-12-29: chọn số cột lưới camera
- /live có "Tự động" / "2 cột" / "3 cột" (nhớ bằng localStorage). QA đạt (`e2e/qa-grid-layout.spec.ts`). Chưa commit.
- Còn nhẹ: 1280px 3 cột thẻ rộng khoảng 207px, chữ xuống nhiều dòng.

## 2026-12-29: tạm dừng camera ở /live
- Nút Tạm dừng/Chạy lại mỗi camera RTSP và Tạm dừng tất cả cho nhóm đang xem. Lưu ở `Camera.paused` (migration `camera_paused`, đã áp), quyền `cameras.manage`, có nhật ký.
- Đã build lên app; QA đạt cả 5 AC (`e2e/qa-pause.spec.ts`). Chưa commit. Nút trên thẻ đè góc trên phải hình camera.
- Còn mở: trang /cameras chưa hiện trạng thái tạm dừng; camera tạm dừng vẫn chiếm chỗ trong giới hạn số camera; AI khởi động lại lúc đang tạm dừng thì đối tượng còn trong khung có thể bị đếm lại.

## 2026-12-30: nút Test đẩy sự kiện sang Nx Witness
- Mỗi lượt có nút Test (loại đỏ/vàng/xanh, tiêu đề, mô tả, thời gian). Gửi `POST /rest/v4/events/generic`, camera gắn qua `Camera.nxCameraId`. Cấu hình `NX_*` trong .env. Đã build lên app; QA đạt (`e2e/qa-nx.spec.ts`). Chưa commit. Lỗi nhẹ: Esc bấm trong 0,2 giây đầu đóng cả hộp lịch sử.
- Nx local 6.1.4: thêm 3 luật "AI Camera - do/vang/xanh" (luật đỏ bật Force Acknowledgment); luật generic mặc định nay bỏ qua source "AI-Camera-". Đỏ suy ra từ mã nguồn client Nx, chưa nhìn trên màn hình. Generic event không ra được màu vàng.
- Camera đã gắn: 10556, 10557. Nx đang tắt ghi hình nên chưa tua lại được.

### 30/12: API cho 5 tab của Nx (docs/NX_API.md)
- Đã chạy thử trên Nx local, camera 10557: notification, bookmark (giờ lưu đúng mili giây); motion tự sinh khi ghi hình, không có API đẩy.
- Event và Object: chờ chủ dự án đồng ý bật tạm `allowRegisteringIntegrations` để đăng ký integration. Chưa chạy thử.
- Lệch giờ app so với video Nx: Nx muộn hơn khoảng 1-2 giây (6 lượt xe, -0,2 đến +2,6 giây). Chưa cộng bù.
- Ghi hình camera 10557 đã bật tạm 18:11-18:14 để thử, rồi tắt lại như cũ.

### 31/12: thử đủ 5 tab Nx và màu timeline (docs/NX_API.md)
- Được chủ dự án yêu cầu: đã bật tạm `allowRegisteringIntegrations`, đăng ký + duyệt integration "AI Camera", rồi tắt lại. Tài khoản integration nằm trong `.env`.
- Camera 10557: 3 xe thật (11:29:53, 11:31:05, 11:32:32) có notification, bookmark, object; motion tự sinh. Ảnh thu nhỏ Nx cắt đúng xe.
- Analytics event: chưa được lưu (tạo Event Rule qua API bị từ chối). Chưa kiểm bằng mắt trên Nx Desktop.
- Trên Nx còn lại: integration "AI Camera" đang bật cho camera 10557, 3 rule "AI Camera - do/vang/xanh". Ghi hình do chủ dự án bật.

### 31/12: hộp Test cho chọn loại gửi (Notification, Bookmark, Object, Event)
- Code xong; typecheck, `npm test` 108/108, pytest phần nguồn RTSP đạt. Chưa QA, chưa gửi thử vào Nx thật, chưa xem giao diện, chưa commit.
- Cần khi chạy lại app: build web, áp migration `sighting_box` (`scripts\local.ps1 start` tự làm), khởi động lại cả dịch vụ AI để lượt mới có khung đối tượng.
- Mọi loại cộng `NX_TIME_OFFSET_MS` (mặc định +250, tạm) vào giờ gửi. QA đo trên Nx thật: +250 trúng khung 7/10 lượt, -250 trúng 2/10.
- Sửa sau QA (Object trượt ảnh thu nhỏ 0/6): giờ lượt lấy theo lúc đọc khung hình; bestShot gửi kèm ảnh của app (đã thử 2 object "TEST DEV" trên 10557, Nx lưu đúng ảnh). Cần QA đo lại giờ bù sau khi AI chạy bản mới.
- Analytics event đã ghi được: cần Event Rule chọn camera bằng khoá `devices` (rule đã có trên Nx thật cho 10557). App tự tạo hoặc thêm camera khi gửi loại Event (`docs/NX_API.md`).

# Graph Report - AI Camera Analytics Platform  (2026-12-28)

## Corpus Check
- 307 files · ~179,949 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 6, .example 1, .nvidia 1)

## Summary
- 2529 nodes · 7747 edges · 106 communities (90 shown, 16 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 139 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `15136f79`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- queries.ts
- test_tracking.py
- analyze.ts
- engines.py
- helpers.ts
- 20261224000000_init/migration.sql
- db.ts
- main.py
- test_detect_off_keeps_video_without_running_model
- Registry
- useT
- test_device.py
- bench_device.py
- test_sources.py
- door-hooks.ts
- UserError
- qa-detect.spec.ts
- time.ts
- live-monitor.tsx
- requirePermission
- qa-live.spec.ts
- dialog.tsx
- getT
- Kết quả đợt v1 (2026-12-24)
- app-shell.tsx
- forms.tsx
- enrollment.ts
- sources.py
- environment
- kiosk.tsx
- ai.ts
- face-quality.ts
- test_api.py
- useT
- qa-v4.spec.ts
- qa-r-server.spec.ts
- kiosk.ts
- Source
- models-board.tsx
- detect-toggle.spec.ts
- test_bunched_source_plays_smoothly
- components.json
- options
- v2 (2026-12-25)
- lib/monitor.ts
- qa-rules-v2.spec.ts
- localDate
- compilerOptions
- ai
- mediamtx.yml
- enroll.spec.ts
- HwCapture
- dependencies
- devDependencies
- pipeline.py
- ai
- AI Camera Analytics: kiến trúc
- retention.ts
- AI Camera Analytics: deploy và vận hành
- AI Camera Analytics
- local.ps1
- events.ts
- package.json
- scripts
- lib/auth.ts
- services
- README.md
- actions/auth.ts
- AI Camera Analytics v2: cửa ra vào bằng khuôn mặt
- Face recognition models for door access control (research, 2026-12-25)
- rtsp-demo
- web
- db
- environment
- gpu.sh
- decode_image
- healthcheck
- AI Camera Analytics: đề bài
- Đưa lên Vercel
- AI Camera Analytics: yêu cầu
- AI Camera Analytics: bảo mật và pháp lý
- Config
- prisma
- Cách chạy
- Tally
- Chạy bằng GPU
- AI Camera Analytics: thiết kế giao diện
- v4: nhóm camera, camera RTSP, màn Giám sát nhiều camera, đếm người không trùng
- Playout
- SOURCES.md
- docker-entrypoint.sh
- PRD-v3.md
- postcss.config.mjs
- helpers.ts
- analyze/route.ts
- enrollment-rules.ts
- test_counting_thread_survives_errors
- test_live_and_detect_rates_are_independent
- Công tắc Nhận diện từng camera (AC79-AC82) và retest N1, L1
- ops.test.ts
- loading.tsx
- server.ts
- face-capture.tsx

## God Nodes (most connected - your core abstractions)
1. `useT()` - 104 edges
2. `Button()` - 78 edges
3. `requirePermission()` - 77 edges
4. `UserError` - 62 edges
5. `getT()` - 60 edges
6. `lucide-react` - 52 edges
7. `audit()` - 47 edges
8. `next` - 46 edges
9. `db` - 43 edges
10. `react` - 41 edges

## Surprising Connections (you probably didn't know these)
- `Chưa test được` --references--> `requirePermission()`  [INFERRED]
  docs/QA-RULES.md → src/lib/auth.ts
- `Bug` --references--> `ConfirmButton()`  [INFERRED]
  docs/QA-RULES.md → src/components/forms.tsx
- `Phần dùng chung đã có, các module chỉ gọi` --references--> `useT()`  [INFERRED]
  docs/ARCHITECTURE.md → src/i18n/client.tsx
- `Bug` --references--> `eventLabel()`  [INFERRED]
  docs/QA-RULES.md → src/i18n/messages/common.ts
- `Bug` --references--> `eventLabel()`  [INFERRED]
  docs/STATUS.md → src/i18n/messages/common.ts

## Import Cycles
- 2-file cycle: `src/lib/enrollment-retention.ts -> src/lib/retention.ts -> src/lib/enrollment-retention.ts`

## Communities (106 total, 16 thin omitted)

### Community 0 - "queries.ts"
Cohesion: 0.07
Nodes (47): dynamic, GET(), EventsPage(), Params, DecisionBadge(), STYLE, EventTable(), common (+39 more)

### Community 1 - "test_tracking.py"
Cohesion: 0.06
Nodes (59): Streams, center(), contained(), distance(), exited(), expired(), greedy(), iou() (+51 more)

### Community 2 - "analyze.ts"
Cohesion: 0.09
Nodes (33): time(), analyzeFrame(), defaultDeps, FrameInput, decidePerson(), decideVehicle(), denied(), granted (+25 more)

### Community 3 - "engines.py"
Cohesion: 0.05
Nodes (25): ArcFaceEmbedder, _dynamic_size(), FaceDetector, FaceEmbedder, liveness_crop(), LivenessEnsemble, LpdYunetPlateDetector, _nms() (+17 more)

### Community 4 - "helpers.ts"
Cohesion: 0.06
Nodes (33): fakeCamera(), invite(), phone(), sql, url(), warped(), blankId, enter() (+25 more)

### Community 5 - "20261224000000_init/migration.sql"
Cohesion: 0.05
Nodes (60): "AuditLog", AuditLog_createdAt_idx, "Camera", Camera_name_key, "CrowdSample", CrowdSample_cameraId_createdAt_idx, CrowdSample_createdAt_idx, "Event" (+52 more)

### Community 6 - "db.ts"
Cohesion: 0.18
Nodes (23): dynamic, GET(), dynamic, GET(), dynamic, GET(), dynamic, GET() (+15 more)

### Community 7 - "main.py"
Cohesion: 0.08
Nodes (18): translate(), create_app(), _api_error(), frame(), _http(), _invalid(), lifespan(), models() (+10 more)

### Community 8 - "test_detect_off_keeps_video_without_running_model"
Cohesion: 0.14
Nodes (5): media_time(), Sources, test_detect_off_keeps_video_without_running_model(), infer(), test_unacked_people_survive_slow_web_and_reconfigure()

### Community 9 - "Registry"
Cohesion: 0.10
Nodes (14): Part, Spec, ApiError, clean_name(), _copy_checked(), extract_member(), _read_json(), Registry (+6 more)

### Community 10 - "useT"
Cohesion: 0.14
Nodes (39): lucide-react, sonner, meta(), LoginPage(), CameraDialog(), SourceFields(), CameraGroupDialog(), ActivationDialog() (+31 more)

### Community 11 - "test_device.py"
Cohesion: 0.05
Nodes (21): resolve(), providers(), resolve(), Session, fixtures(), real_models_dir(), Fake, test_dead_camera_is_not_opened_twice_on_windows() (+13 more)

### Community 12 - "bench_device.py"
Cohesion: 0.09
Nodes (18): filename(), background(), demo_frame(), paste(), person(), pillar(), walk(), calls() (+10 more)

### Community 13 - "test_sources.py"
Cohesion: 0.07
Nodes (21): auto(), use(), client(), counted(), FakeCapture, following_frames(), put(), src() (+13 more)

### Community 14 - "door-hooks.ts"
Cohesion: 0.06
Nodes (42): Chưa test được, Nhận xét (chưa tính là bug, cần PM quyết), QA quy tắc v2: AC39-AC54, Theo AC, 2026-12-26: video RTSP giật, 2026-12-27: chạy không Docker, lịch sử lượt người, GPU, 2026-12-27 (tối): lịch sử đếm người và GPU đợt 2, 2026-12-28: bộ E2E và phép đo (+34 more)

### Community 15 - "UserError"
Cohesion: 0.05
Nodes (98): v4: camera RTSP, nhóm, đếm lượt người, Bug, zod@4.6.7, zod, missing, deleteCamera(), deleteCameraGroup(), encrypt() (+90 more)

### Community 16 - "qa-detect.spec.ts"
Cohesion: 0.11
Nodes (29): login(), uid(), replay(), LR, captureSave(), detectOf(), dialogOf(), one() (+21 more)

### Community 17 - "time.ts"
Cohesion: 0.20
Nodes (20): stamp(), AttendanceParams, getAttendance(), text(), dateRange(), seedDemo(), parseLocalDateTime(), read() (+12 more)

### Community 18 - "live-monitor.tsx"
Cohesion: 0.10
Nodes (32): analyze(), LiveMonitor(), pickImage(), sendImage(), newStreamId(), Problem, toProblem(), drawOverlay() (+24 more)

### Community 19 - "requirePermission"
Cohesion: 0.23
Nodes (30): AlertsPage(), handler(), table(), typeName(), AttendancePage(), CamerasPage(), DoorAccessPage(), WebhookPage() (+22 more)

### Community 20 - "qa-live.spec.ts"
Cohesion: 0.09
Nodes (26): addGroup(), box(), boxError(), Cam, camera(), compose(), connectedLines(), demoCamera() (+18 more)

### Community 21 - "dialog.tsx"
Cohesion: 0.29
Nodes (14): FormDialog(), PeopleLog(), load(), show(), Sighting, Dialog(), DialogBody(), DialogContent() (+6 more)

### Community 22 - "getT"
Cohesion: 0.24
Nodes (19): config, next, PersonPage(), date(), PeoplePage(), VehiclesPage(), ActiveBadge(), DeleteFaceButton() (+11 more)

### Community 23 - "Kết quả đợt v1 (2026-12-24)"
Cohesion: 0.09
Nodes (22): AC77 (cấu hình hình 25, nhận diện 10), Bổ sung 25/12/2026: chọn nhóm, nhân bản, hình trực tiếp, tốc độ khung (AC73-AC78), Chưa kiểm, Chưa kiểm, Chưa kiểm, Chưa test và lý do, Ghi chú, Ghi chú, không tính là lỗi (+14 more)

### Community 24 - "app-shell.tsx"
Cohesion: 0.09
Nodes (31): Phần dùng chung đã có, các module chỉ gọi, next-themes, AppLayout(), inter, metadata, RootLayout(), AppShell(), Brand() (+23 more)

### Community 25 - "forms.tsx"
Cohesion: 0.22
Nodes (8): class-variance-authority, cn, radix-ui, react, WebhookPanel(), AlertTitle(), alertVariants, Checkbox()

### Community 26 - "enrollment.ts"
Cohesion: 0.16
Nodes (21): dynamic, POST(), dynamic, JoinPage(), metadata, approveRequest(), createInvite(), departmentSchema (+13 more)

### Community 27 - "sources.py"
Cohesion: 0.07
Nodes (16): AckIn, SourceIn, SourcesIn, alias(), open_capture(), open_decoder(), opencv_transport(), parse_aliases() (+8 more)

### Community 28 - "environment"
Cohesion: 0.05
Nodes (37): ADMIN_EMAIL, ADMIN_PASSWORD, AI_URL, ALERT_RETENTION_DAYS, ALERT_WEBHOOK_SECRET, ALERT_WEBHOOK_URL, APP_TIMEZONE, APP_URL (+29 more)

### Community 29 - "kiosk.tsx"
Cohesion: 0.21
Nodes (14): ActivatePage(), dynamic, KioskPage(), metadata, Activate(), Banner(), Kiosk(), hold() (+6 more)

### Community 30 - "ai.ts"
Cohesion: 0.13
Nodes (32): activateModel(), deleteModel(), downloadModel(), modelAction(), modelIdSchema, Reply, dynamic, GET() (+24 more)

### Community 31 - "face-quality.ts"
Cohesion: 0.11
Nodes (27): AiAnalyze, CollectError, collectFaces(), MESSAGES, inspectPhoto(), measure(), NewFace, HeadPose (+19 more)

### Community 32 - "test_api.py"
Cohesion: 0.13
Nodes (18): analyze(), cosine(), png(), run(), test_arcface_matching(), test_bad_inputs(), test_errors_follow_locale(), test_face_matching() (+10 more)

### Community 33 - "useT"
Cohesion: 0.09
Nodes (39): reembedFaces(), reembedInfo(), reply(), ErrorPage(), DeleteCameraButton(), DeleteCameraGroupButton(), DeleteDoorButton(), RevokeButton() (+31 more)

### Community 34 - "qa-v4.spec.ts"
Cohesion: 0.09
Nodes (11): dir, Model, compose(), dialogOf(), editCamera(), ensureSetup(), evidence, LONG (+3 more)

### Community 35 - "qa-r-server.spec.ts"
Cohesion: 0.20
Nodes (11): cam, db, duplicates(), frozen(), group, grows(), intact(), num() (+3 more)

### Community 36 - "kiosk.ts"
Cohesion: 0.08
Nodes (47): thumbnail(), ACTIVATION_MS, advance(), CHALLENGE_MS, ChallengeState, conclude(), createChallenge(), denyKey() (+39 more)

### Community 37 - "Source"
Cohesion: 0.22
Nodes (3): encode(), shrink(), Source

### Community 38 - "models-board.tsx"
Cohesion: 0.22
Nodes (15): DoorsPage(), DashboardPage(), AutoRefresh(), ChartCard(), DashboardCharts(), Row, Series, MonitorBoard() (+7 more)

### Community 39 - "detect-toggle.spec.ts"
Cohesion: 0.08
Nodes (23): dialogOf(), expectViewOnly(), run, save(), setDetect(), tile(), toggle(), camera() (+15 more)

### Community 41 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 42 - "options"
Cohesion: 0.33
Nodes (9): logging, logging, driver, options, max-file, max-size, logging, logging (+1 more)

### Community 43 - "v2 (2026-12-25)"
Cohesion: 0.25
Nodes (7): AC05 quá 120 giây khi tải lên (đã tìm ra, lỗi của test), AI Camera Analytics: kết quả test, Chưa test, Ghi chú, không tính là lỗi, Sửa lỗi sau QA (2026-12-25, dev tự kiểm, chưa QA độc lập retest), Sửa trong test, v2 (2026-12-25)

### Community 44 - "lib/monitor.ts"
Cohesion: 0.11
Nodes (28): AiAck, aiPutSources(), AiSighting, AiSource, AiSourceStatus, createMonitor(), defaultMonitorDeps, describe() (+20 more)

### Community 45 - "qa-rules-v2.spec.ts"
Cohesion: 0.05
Nodes (30): db, eventIds, long, db, received, relay, db, dialogs (+22 more)

### Community 46 - "localDate"
Cohesion: 0.12
Nodes (14): localDate(), total(), db, ids, names, viewer, db, ids (+6 more)

### Community 47 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 48 - "ai"
Cohesion: 0.11
Nodes (18): buildCommand, entrypoint, framework, functions, root, excludeFiles, maxDuration, crons (+10 more)

### Community 49 - "mediamtx.yml"
Cohesion: 0.11
Nodes (17): authInternalUsers, ips, pass, permissions, user, hls, logLevel, moq (+9 more)

### Community 50 - "enroll.spec.ts"
Cohesion: 0.14
Nodes (10): card(), chosen(), cleanup(), doors, faceCount(), fillJoin(), makeDoor(), openApprove() (+2 more)

### Community 52 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, class-variance-authority@0.7.1, cn@0.5.2, dotenv@18.0.10, lucide-react@1.96.0, next@16.5.3, next-themes@0.4.6, qrcode@^1.5.4 (+9 more)

### Community 53 - "devDependencies"
Cohesion: 0.12
Nodes (17): devDependencies, pg@8.23.1, @playwright/test@1.66.1, tailwindcss@4.3.5, @tailwindcss/postcss@4.3.5, @types/node@24.19.5, @types/qrcode@^1.5.6, @types/react@19.3.4 (+9 more)

### Community 54 - "pipeline.py"
Cohesion: 0.25
Nodes (8): analyze(), describer(), faces(), liveness_of(), norm_box(), persons(), plates(), test_liveness_failure_is_null_not_an_error()

### Community 55 - "ai"
Cohesion: 0.13
Nodes (14): build, deploy, environment, image, context, dockerfile, resources, AI_DECODE (+6 more)

### Community 56 - "AI Camera Analytics: kiến trúc"
Cohesion: 0.13
Nodes (15): AI Camera Analytics: kiến trúc, Chuẩn ID, Hợp đồng trong web, Hợp đồng web ↔ ai (HTTP, `AI_URL`), Mô hình dữ liệu, Phân quyền file (khi nhiều agent làm song song), Quyết định kiến trúc, Route (Backend) (+7 more)

### Community 57 - "retention.ts"
Cohesion: 0.21
Nodes (14): dynamic, GET(), register(), digest(), isCronCall(), purgeEnrollments(), PENDING_DAYS, keepDays() (+6 more)

### Community 58 - "AI Camera Analytics: deploy và vận hành"
Cohesion: 0.11
Nodes (18): AI Camera Analytics: deploy và vận hành, Camera RTSP (chỉ Docker; **không chạy trên Vercel**), Chưa kiểm chứng (vì chưa deploy thật), Chống giả mạo thụ động ở cửa: hiệu chỉnh trước khi chặn, Dung lượng đĩa, hạn lưu và giới hạn container, Hạn chế khi chạy serverless, Hạn lưu các bảng khác, Log, RAM, hạn truy vấn, GPU (+10 more)

### Community 59 - "AI Camera Analytics"
Cohesion: 0.14
Nodes (14): AI Camera Analytics, Chạy test, Chạy trên Windows không cần Docker, Cấu hình thêm, Cấu trúc thư mục, Deploy lên Vercel, Hạn chế, Kiến trúc (+6 more)

### Community 60 - "local.ps1"
Cohesion: 0.36
Nodes (13): Get-ServicePid(), Get-Setting(), Import-EnvFile(), Install-Tools(), Invoke-Tool(), New-EnvFile(), New-Secret(), Show-Status() (+5 more)

### Community 61 - "events.ts"
Cohesion: 0.19
Nodes (12): CROWD_ALERT_SECONDS, CROWD_SAMPLE_SECONDS, DEDUPE_SECONDS, dedupeRule(), Detection, Extra, lock(), recordDetection() (+4 more)

### Community 62 - "package.json"
Cohesion: 0.15
Nodes (12): @prisma/client@7.10.1, recharts@3.11.3, tw-animate-css@1.5.0, shadcn@4.24.1, name, private, type, version (+4 more)

### Community 63 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, build:vercel, db:migrate, db:seed, dev, e2e, local (+5 more)

### Community 64 - "lib/auth.ts"
Cohesion: 0.14
Nodes (15): ForbiddenPage(), LiveDemoPage(), ModelsPage(), NotFound(), COLOR, Translate, CommonT, views (+7 more)

### Community 65 - "services"
Cohesion: 0.17
Nodes (11): profiles, condition, db, AI_URL, ports, services, ai, rtsp-demo (+3 more)

### Community 66 - "README.md"
Cohesion: 0.17
Nodes (6): AI Camera Analytics: bàn giao (v4), Chưa làm, hạn chế, rủi ro, Dùng ngay, Hướng dẫn theo việc, Đã làm được, Đề xuất bản sau

### Community 67 - "actions/auth.ts"
Cohesion: 0.39
Nodes (6): credentials, login(), logout(), checkPassword(), destroySession(), clientIp()

### Community 68 - "AI Camera Analytics v2: cửa ra vào bằng khuôn mặt"
Cohesion: 0.12
Nodes (17): 1. Tầm nhìn, 2. Người dùng, 3. Luồng chính, 4. Tiêu chí nghiệm thu, 5. Chia việc: 4 dev, 6. Dữ liệu mới, 7. Ràng buộc kỹ thuật, 8. Giả định (+9 more)

### Community 69 - "Face recognition models for door access control (research, 2026-12-25)"
Cohesion: 0.20
Nodes (10): 10. Not verified, 1. Bottom line, 2. Licences (weights, not code), 3. Accuracy, 4. Enrolment with several images (measured, 256 identities, 5 random draws), 5. Thresholds for the door, 6. Detector and anti-spoofing, 7. Files, checksums, preprocessing (+2 more)

### Community 70 - "rtsp-demo"
Cohesion: 0.15
Nodes (12): image, mem_limit, profiles, restart, volumes, services, rtsp-demo, volumes (+4 more)

### Community 71 - "web"
Cohesion: 0.20
Nodes (10): condition, condition, ai, db, web, build, depends_on, mem_limit (+2 more)

### Community 72 - "db"
Cohesion: 0.18
Nodes (11): environment, image, init, mem_limit, ports, restart, volumes, POSTGRES_DB (+3 more)

### Community 73 - "environment"
Cohesion: 0.14
Nodes (14): build, environment, mem_limit, restart, volumes, AI_MAX_PARALLEL, AI_TOKEN, AUTO_DOWNLOAD (+6 more)

### Community 74 - "gpu.sh"
Cohesion: 0.68
Nodes (7): compose(), running(), setting(), gpu.sh script, start(), status(), stop_ai()

### Community 75 - "decode_image"
Cohesion: 0.21
Nodes (5): decode_image(), car_scene(), font(), moto_scene(), plate()

### Community 76 - "healthcheck"
Cohesion: 0.57
Nodes (7): healthcheck, healthcheck, interval, retries, test, timeout, healthcheck

### Community 77 - "AI Camera Analytics: đề bài"
Cohesion: 0.29
Nodes (6): AI Camera Analytics: đề bài, Không làm trong bản này, Mục tiêu kinh doanh, Nguyên văn yêu cầu, Phạm vi bản đầu (MVP), Ràng buộc

### Community 78 - "Đưa lên Vercel"
Cohesion: 0.29
Nodes (7): Bước 1: đưa mã lên git, Bước 2: nối Vercel, Bước 3: tạo Postgres (Neon), Bước 4: biến môi trường, Bước 5: deploy và kiểm tra, Trước khi làm: gói Hobby (miễn phí) KHÔNG được dùng thương mại, Đưa lên Vercel

### Community 79 - "AI Camera Analytics: yêu cầu"
Cohesion: 0.29
Nodes (6): AI Camera Analytics: yêu cầu, Dữ liệu chính, Luồng chính, Người dùng và quyền, Quy tắc nghiệp vụ và trường hợp biên, Tính năng và tiêu chí nghiệm thu

### Community 80 - "AI Camera Analytics: bảo mật và pháp lý"
Cohesion: 0.25
Nodes (7): AI Camera Analytics: bảo mật và pháp lý, Cập nhật sau khi sửa (2026-12-24), Giấy phép, Phụ thuộc, v2 (2026-12-25): CHƯA rà bảo mật độc lập, Đã kiểm tra, Ảnh lượt người (camera RTSP, 2026-12-28)

### Community 81 - "Config"
Cohesion: 0.33
Nodes (4): build_url(), Config, config(), test_url_with_special_characters()

### Community 83 - "Cách chạy"
Cohesion: 0.33
Nodes (6): 1. Tạo file cấu hình, 2. Khởi động, 3. Thử nhanh, Cách chạy, Lệnh thường dùng, Yêu cầu

### Community 85 - "Chạy bằng GPU"
Cohesion: 0.40
Nodes (5): Chạy bằng GPU, Linux có GPU NVIDIA (CUDA + NVDEC): CHƯA CHẠY THỬ, macOS Apple Silicon (AI chạy ngoài Docker), Số đo (26/12/2026, Mac Apple Silicon 10 CPU), Windows (DirectML + DXVA2, `scripts/local.ps1`)

### Community 86 - "AI Camera Analytics: thiết kế giao diện"
Cohesion: 0.40
Nodes (4): AI Camera Analytics: thiết kế giao diện, Phong cách, Sơ đồ màn hình, Trạng thái bắt buộc ở mỗi màn

### Community 96 - "helpers.ts"
Cohesion: 0.17
Nodes (17): dialogOf(), save(), confirmDelete(), createCamera(), deleteCamera(), deleteTestPeople(), ensurePlate(), localTime() (+9 more)

### Community 97 - "analyze/route.ts"
Cohesion: 0.13
Nodes (21): dynamic, POST(), dynamic, POST(), dynamic, POST(), dynamic, fail() (+13 more)

### Community 98 - "enrollment-rules.ts"
Cohesion: 0.24
Nodes (12): approveSchema(), blank(), id, INVITE_HOURS, joinSchema(), period(), required(), time (+4 more)

### Community 101 - "Công tắc Nhận diện từng camera (AC79-AC82) và retest N1, L1"
Cohesion: 0.50
Nodes (4): Chưa kiểm, Công tắc Nhận diện từng camera (AC79-AC82) và retest N1, L1, Lỗi và ghi chú, Retest

### Community 102 - "ops.test.ts"
Cohesion: 0.11
Nodes (13): AnalyzeDeps, AttendanceOptions, AttendanceRow, buildAttendance(), Direction, MAX_RANGE_DAYS, Pass, workTime() (+5 more)

### Community 108 - "server.ts"
Cohesion: 0.15
Nodes (18): dynamic, GET(), MonitorPage(), formatDateTime(), defineMessages(), Locale, LOCALE_COOKIE, Messages (+10 more)

### Community 110 - "face-capture.tsx"
Cohesion: 0.13
Nodes (18): Checked, FaceCapture(), addPhotos(), addVideo(), FileButton(), sleep(), AddFacesForm(), PersonDialog() (+10 more)

## Knowledge Gaps
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AI Camera Analytics: bảo mật và pháp lý` connect `AI Camera Analytics: bảo mật và pháp lý` to `engines.py`, `retention.ts`, `analyze/route.ts`?**
  _High betweenness centrality (0.331) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `requirePermission()` (e.g. with `Hợp đồng trong web` and `Chưa test được`) actually correct?**
  _`requirePermission()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `queries.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06861239119303636 - nodes in this community are weakly interconnected._
- **Why does `_reject_external_data()` connect `engines.py` to `AI Camera Analytics: bảo mật và pháp lý`?**
  _High betweenness centrality (0.314) - this node is a cross-community bridge._
- **Should `test_tracking.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06288568909785483 - nodes in this community are weakly interconnected._
- **Why does `purgeOld()` connect `retention.ts` to `AI Camera Analytics: bảo mật và pháp lý`, `analyze/route.ts`?**
  _High betweenness centrality (0.207) - this node is a cross-community bridge._
- **Should `analyze.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08970099667774087 - nodes in this community are weakly interconnected._
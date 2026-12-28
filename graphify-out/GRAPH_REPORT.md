# Graph Report - AI Camera Analytics Platform  (2026-12-28)

## Corpus Check
- 297 files · ~166,657 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 6, .example 1, .nvidia 1)

## Summary
- 2388 nodes · 7400 edges · 96 communities (88 shown, 8 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9c0d5900`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- requirePermission
- test_tracking.py
- enrollment.ts
- engines.py
- helpers.ts
- 20261224000000_init/migration.sql
- db.ts
- main.py
- Source
- Registry
- useT
- test_device.py
- bench_device.py
- test_sources.py
- door-hooks.ts
- audit
- qa-detect.spec.ts
- time.ts
- live-monitor.tsx
- qa-v2.spec.ts
- qa-live.spec.ts
- forms.tsx
- queries.ts
- Kết quả đợt v1 (2026-12-24)
- app-shell.tsx
- lucide-react
- UserError
- sources.py
- environment
- client.tsx
- ai.ts
- face-quality.ts
- test_api.py
- enrollments.ts
- qa-v4.spec.ts
- analyze.ts
- kiosk.ts
- liveness.test.ts
- models-board.tsx
- detect-toggle.spec.ts
- monitor-board.tsx
- components.json
- getDashboard
- forms.ts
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
- actions/ops.ts
- services
- README.md
- actions/auth.ts
- AI Camera Analytics v2: cửa ra vào bằng khuôn mặt
- Face recognition models for door access control (research, 2026-12-25)
- ai
- web
- db
- environment
- gpu.sh
- make_plates.py
- healthcheck
- AI Camera Analytics: đề bài
- Đưa lên Vercel
- AI Camera Analytics: yêu cầu
- AI Camera Analytics: bảo mật và pháp lý
- 4. Tiêu chí nghiệm thu
- dotenv
- Cách chạy
- rtsp-demo
- Chạy bằng GPU
- AI Camera Analytics: thiết kế giao diện
- v4: nhóm camera, camera RTSP, màn Giám sát nhiều camera, đếm người không trùng
- cosine
- SOURCES.md
- docker-entrypoint.sh
- PRD-v3.md
- postcss.config.mjs

## God Nodes (most connected - your core abstractions)
1. `useT()` - 96 edges
2. `requirePermission()` - 77 edges
3. `Button()` - 75 edges
4. `UserError` - 62 edges
5. `getT()` - 60 edges
6. `lucide-react` - 51 edges
7. `audit()` - 47 edges
8. `next` - 45 edges
9. `db` - 42 edges
10. `react` - 40 edges

## Surprising Connections (you probably didn't know these)
- `Theo AC` --references--> `raiseAlert()`  [INFERRED]
  docs/QA-RULES.md → src/lib/alerts.ts
- `Chưa test được` --references--> `requirePermission()`  [INFERRED]
  docs/QA-RULES.md → src/lib/auth.ts
- `8. Integration notes for this project (read before swapping the model)` --references--> `FaceEmbedder`  [INFERRED]
  docs/FACE-MODELS.md → ai/app/engines.py
- `AI Camera Analytics: bảo mật và pháp lý` --references--> `_reject_external_data()`  [INFERRED]
  docs/SECURITY.md → ai/app/validate.py
- `AI Camera Analytics: bảo mật và pháp lý` --references--> `fail()`  [INFERRED]
  docs/SECURITY.md → src/app/api/models/upload/route.ts

## Import Cycles
- 2-file cycle: `src/lib/enrollment-retention.ts -> src/lib/retention.ts -> src/lib/enrollment-retention.ts`

## Communities (96 total, 8 thin omitted)

### Community 0 - "requirePermission"
Cohesion: 0.07
Nodes (96): config, next, dynamic, GET(), dynamic, GET(), AlertsPage(), table() (+88 more)

### Community 1 - "test_tracking.py"
Cohesion: 0.06
Nodes (59): Streams, center(), contained(), distance(), exited(), expired(), greedy(), iou() (+51 more)

### Community 2 - "enrollment.ts"
Cohesion: 0.05
Nodes (55): zod, dynamic, POST(), dynamic, JoinPage(), metadata, AiAnalyze, modelThresholds() (+47 more)

### Community 3 - "engines.py"
Cohesion: 0.05
Nodes (25): ArcFaceEmbedder, _dynamic_size(), FaceDetector, FaceEmbedder, liveness_crop(), LivenessEnsemble, LpdYunetPlateDetector, _nms() (+17 more)

### Community 4 - "helpers.ts"
Cohesion: 0.08
Nodes (38): dialogOf(), save(), fakeCamera(), invite(), phone(), sql, url(), warped() (+30 more)

### Community 5 - "20261224000000_init/migration.sql"
Cohesion: 0.06
Nodes (58): "AuditLog", AuditLog_createdAt_idx, "Camera", Camera_name_key, "CrowdSample", CrowdSample_cameraId_createdAt_idx, CrowdSample_createdAt_idx, "Event" (+50 more)

### Community 6 - "db.ts"
Cohesion: 0.11
Nodes (44): dynamic, POST(), dynamic, GET(), dynamic, GET(), dynamic, GET() (+36 more)

### Community 7 - "main.py"
Cohesion: 0.06
Nodes (21): translate(), decode_image(), create_app(), _api_error(), frame(), _http(), _invalid(), lifespan() (+13 more)

### Community 8 - "Source"
Cohesion: 0.06
Nodes (13): build_url(), Config, media_time(), Playout, Source, Sources, test_bunched_source_plays_smoothly(), test_detect_off_keeps_video_without_running_model() (+5 more)

### Community 9 - "Registry"
Cohesion: 0.10
Nodes (14): Part, Spec, ApiError, clean_name(), _copy_checked(), extract_member(), _read_json(), Registry (+6 more)

### Community 10 - "useT"
Cohesion: 0.15
Nodes (39): ErrorPage(), CameraDialog(), DeleteCameraButton(), SourceFields(), CameraGroupDialog(), DeleteCameraGroupButton(), ActivationDialog(), DoorDialog() (+31 more)

### Community 11 - "test_device.py"
Cohesion: 0.06
Nodes (16): resolve(), providers(), resolve(), Session, fixtures(), real_models_dir(), Fake, test_decode_choice() (+8 more)

### Community 12 - "bench_device.py"
Cohesion: 0.09
Nodes (18): filename(), background(), demo_frame(), paste(), person(), pillar(), walk(), calls() (+10 more)

### Community 13 - "test_sources.py"
Cohesion: 0.06
Nodes (20): auto(), use(), client(), counted(), FakeCapture, following_frames(), put(), src() (+12 more)

### Community 14 - "door-hooks.ts"
Cohesion: 0.07
Nodes (38): 2026-12-26: video RTSP giật, 2026-12-27: chạy không Docker, lịch sử lượt người, GPU, 2026-12-27 (tối): lịch sử đếm người và GPU đợt 2, AI Camera Analytics: tiến độ, Backlog (lát dọc), Bug, Chờ chủ dự án, Giả định và quyết định (+30 more)

### Community 15 - "audit"
Cohesion: 0.17
Nodes (33): v4: camera RTSP, nhóm, đếm lượt người, deleteCamera(), deleteCameraGroup(), encrypt(), refresh(), saveCamera(), saveCameraGroup(), secretOf() (+25 more)

### Community 16 - "qa-detect.spec.ts"
Cohesion: 0.11
Nodes (28): login(), replay(), LR, captureSave(), detectOf(), dialogOf(), one(), Options (+20 more)

### Community 17 - "time.ts"
Cohesion: 0.12
Nodes (29): stamp(), AiSighting, AttendanceOptions, AttendanceRow, buildAttendance(), AttendanceParams, getAttendance(), text() (+21 more)

### Community 18 - "live-monitor.tsx"
Cohesion: 0.10
Nodes (29): Checked, FaceCapture(), addPhotos(), addVideo(), sleep(), eachFrame(), wait(), analyze() (+21 more)

### Community 19 - "qa-v2.spec.ts"
Cohesion: 0.07
Nodes (19): fakeCamera(), db, received, relay, makeUser(), createDoor(), device(), lastEvent() (+11 more)

### Community 20 - "qa-live.spec.ts"
Cohesion: 0.08
Nodes (21): addGroup(), box(), boxError(), Cam, camera(), compose(), connectedLines(), demoCamera() (+13 more)

### Community 21 - "forms.tsx"
Cohesion: 0.12
Nodes (30): DeleteDoorButton(), RevokeButton(), DeleteFaceButton(), DeletePersonButton(), ConfirmButton(), PeopleLog(), load(), show() (+22 more)

### Community 22 - "queries.ts"
Cohesion: 0.10
Nodes (28): CameraRow, DashboardData, EventFilter, EventRow, ModelInfo, MonitorCamera, Page, PersonDetail (+20 more)

### Community 23 - "Kết quả đợt v1 (2026-12-24)"
Cohesion: 0.06
Nodes (33): AC05 quá 120 giây khi tải lên (đã tìm ra, lỗi của test), AC77 (cấu hình hình 25, nhận diện 10), AI Camera Analytics: kết quả test, Bổ sung 25/12/2026: chọn nhóm, nhân bản, hình trực tiếp, tốc độ khung (AC73-AC78), Chưa kiểm, Chưa kiểm, Chưa kiểm, Chưa kiểm (+25 more)

### Community 24 - "app-shell.tsx"
Cohesion: 0.11
Nodes (24): next-themes, AppLayout(), inter, metadata, RootLayout(), AppShell(), Brand(), NAV (+16 more)

### Community 25 - "lucide-react"
Cohesion: 0.18
Nodes (17): class-variance-authority, cn, lucide-react, radix-ui, react, sonner, LoginPage(), ActivationPanel() (+9 more)

### Community 26 - "UserError"
Cohesion: 0.17
Nodes (22): deleteRole(), refresh(), saveRole(), deleteUser(), refresh(), saveUser(), Actor, assertCanDeleteRole() (+14 more)

### Community 27 - "sources.py"
Cohesion: 0.09
Nodes (16): alias(), encode(), open_capture(), open_decoder(), opencv_transport(), parse_aliases(), probe_udp(), run() (+8 more)

### Community 28 - "environment"
Cohesion: 0.07
Nodes (30): ADMIN_EMAIL, ADMIN_PASSWORD, AI_URL, ALERT_WEBHOOK_SECRET, ALERT_WEBHOOK_URL, APP_TIMEZONE, APP_URL, ATTENDANCE_RETENTION_DAYS (+22 more)

### Community 29 - "client.tsx"
Cohesion: 0.14
Nodes (23): Phần dùng chung đã có, các module chỉ gọi, ActivatePage(), dynamic, KioskPage(), metadata, Activate(), Banner(), Kiosk() (+15 more)

### Community 30 - "ai.ts"
Cohesion: 0.16
Nodes (26): activateModel(), deleteModel(), downloadModel(), modelAction(), modelIdSchema, reembedFaces(), Reply, reply() (+18 more)

### Community 31 - "face-quality.ts"
Cohesion: 0.13
Nodes (21): inspectPhoto(), measure(), HeadPose, headPose(), IDEAL, Issue, laplacianVariance(), leftSign() (+13 more)

### Community 32 - "test_api.py"
Cohesion: 0.13
Nodes (18): analyze(), cosine(), png(), run(), test_arcface_matching(), test_bad_inputs(), test_errors_follow_locale(), test_face_matching() (+10 more)

### Community 33 - "enrollments.ts"
Cohesion: 0.13
Nodes (22): Bug, Chưa test được, Nhận xét (chưa tính là bug, cần PM quyết), QA quy tắc v2: AC39-AC54, Theo AC, approveRequest(), createInvite(), grantAccess() (+14 more)

### Community 34 - "qa-v4.spec.ts"
Cohesion: 0.09
Nodes (11): dir, Model, compose(), dialogOf(), editCamera(), ensureSetup(), evidence, LONG (+3 more)

### Community 35 - "analyze.ts"
Cohesion: 0.15
Nodes (22): time(), analyzeFrame(), defaultDeps, FrameInput, decidePerson(), decideVehicle(), denied(), granted (+14 more)

### Community 36 - "kiosk.ts"
Cohesion: 0.15
Nodes (24): nearestFace(), thumbnail(), ACTIVATION_MS, advance(), CHALLENGE_MS, ChallengeState, conclude(), createChallenge() (+16 more)

### Community 37 - "liveness.test.ts"
Cohesion: 0.11
Nodes (23): KIOSK_MAX_BODY, KioskHint, KioskReply, Action, LivenessConfig, Observation, PassiveConfig, PassiveMode (+15 more)

### Community 38 - "models-board.tsx"
Cohesion: 0.19
Nodes (19): reembedInfo(), DoorsPage(), ChartCard(), DashboardCharts(), Row, Series, ConfirmingActivate(), ModelItem() (+11 more)

### Community 39 - "detect-toggle.spec.ts"
Cohesion: 0.11
Nodes (16): dialogOf(), expectViewOnly(), run, save(), setDetect(), tile(), toggle(), empty (+8 more)

### Community 40 - "monitor-board.tsx"
Cohesion: 0.20
Nodes (15): Listener, LiveFeed, LiveFrame, read(), sleep(), useLiveFeed(), MonitorBoard(), RtspView() (+7 more)

### Community 41 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 42 - "getDashboard"
Cohesion: 0.12
Nodes (13): db, main(), Feature, seedDemo(), PERMISSION, stableUuidv7(), timeHex(), ALL_PERMISSIONS (+5 more)

### Community 43 - "forms.ts"
Cohesion: 0.13
Nodes (13): split(), cameraGroupSchema, cameraSchema, checkbox, day, optionalId, roleSchema, time (+5 more)

### Community 44 - "lib/monitor.ts"
Cohesion: 0.16
Nodes (16): aiPutSources(), AiSource, AiSourceStatus, createMonitor(), defaultMonitorDeps, describe(), MonitorDeps, RtspCamera (+8 more)

### Community 45 - "qa-rules-v2.spec.ts"
Cohesion: 0.12
Nodes (12): db, fakeInfer(), Hit, invite(), join(), local(), pass(), pending() (+4 more)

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
Nodes (9): chosen(), cleanup(), doors, faceCount(), fillJoin(), makeDoor(), query(), sql (+1 more)

### Community 51 - "HwCapture"
Cohesion: 0.15
Nodes (4): HwCapture, test_dead_camera_is_not_opened_twice_on_windows(), test_hardware_decode_starts_at_a_keyframe_and_skips_bad_packets(), decode()

### Community 52 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, class-variance-authority@0.7.1, cn@0.5.2, lucide-react@1.96.0, next@16.5.3, next-themes@0.4.6, qrcode@^1.5.4, radix-ui@1.9.1 (+9 more)

### Community 53 - "devDependencies"
Cohesion: 0.12
Nodes (17): devDependencies, pg@8.23.1, @playwright/test@1.66.1, shadcn@4.24.1, tailwindcss@4.3.5, @types/node@24.19.5, @types/qrcode@^1.5.6, @types/react@19.3.4 (+9 more)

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
Cohesion: 0.25
Nodes (10): dynamic, GET(), register(), digest(), isCronCall(), purgeEnrollments(), PENDING_DAYS, maybePurge() (+2 more)

### Community 58 - "AI Camera Analytics: deploy và vận hành"
Cohesion: 0.14
Nodes (14): AI Camera Analytics: deploy và vận hành, Camera RTSP (chỉ Docker; **không chạy trên Vercel**), Chưa kiểm chứng (vì chưa deploy thật), Chống giả mạo thụ động ở cửa: hiệu chỉnh trước khi chặn, Hạn chế khi chạy serverless, Lên server riêng bằng Docker (chưa thực hiện), Mở rộng cho hệ thống lớn, Nâng cấp sang ID UUID v7 (migration `20261225200000_uuid_v7`) (+6 more)

### Community 59 - "AI Camera Analytics"
Cohesion: 0.14
Nodes (14): AI Camera Analytics, Chạy test, Chạy trên Windows không cần Docker, Cấu hình thêm, Cấu trúc thư mục, Deploy lên Vercel, Hạn chế, Kiến trúc (+6 more)

### Community 60 - "local.ps1"
Cohesion: 0.36
Nodes (13): Get-ServicePid(), Get-Setting(), Import-EnvFile(), Install-Tools(), Invoke-Tool(), New-EnvFile(), New-Secret(), Show-Status() (+5 more)

### Community 61 - "events.ts"
Cohesion: 0.23
Nodes (11): CROWD_ALERT_SECONDS, CROWD_SAMPLE_SECONDS, dedupeRule(), Detection, Extra, lock(), recordDetection(), recordLine() (+3 more)

### Community 62 - "package.json"
Cohesion: 0.15
Nodes (12): @prisma/client@7.10.1, react-dom@19.3.1, recharts@3.11.3, @tailwindcss/postcss@4.3.5, name, private, type, version (+4 more)

### Community 63 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, build:vercel, db:migrate, db:seed, dev, e2e, local (+5 more)

### Community 64 - "actions/ops.ts"
Cohesion: 0.31
Nodes (11): missing, ackAlert(), attempt(), command(), findDoor(), newSecret(), remoteUnlock(), rotateWebhookSecret() (+3 more)

### Community 65 - "services"
Cohesion: 0.17
Nodes (11): profiles, condition, db, AI_URL, ports, services, ai, rtsp-demo (+3 more)

### Community 66 - "README.md"
Cohesion: 0.17
Nodes (6): AI Camera Analytics: bàn giao (v4), Chưa làm, hạn chế, rủi ro, Dùng ngay, Hướng dẫn theo việc, Đã làm được, Đề xuất bản sau

### Community 67 - "actions/auth.ts"
Cohesion: 0.29
Nodes (9): credentials, login(), logout(), checkPassword(), createSession(), destroySession(), sha256(), clientIp() (+1 more)

### Community 68 - "AI Camera Analytics v2: cửa ra vào bằng khuôn mặt"
Cohesion: 0.18
Nodes (11): 1. Tầm nhìn, 2. Người dùng, 3. Luồng chính, 5. Chia việc: 4 dev, 6. Dữ liệu mới, 7. Ràng buộc kỹ thuật, 8. Giả định, 9. Rủi ro (+3 more)

### Community 69 - "Face recognition models for door access control (research, 2026-12-25)"
Cohesion: 0.20
Nodes (10): 10. Not verified, 1. Bottom line, 2. Licences (weights, not code), 3. Accuracy, 4. Enrolment with several images (measured, 256 identities, 5 random draws), 5. Thresholds for the door, 6. Detector and anti-spoofing, 7. Files, checksums, preprocessing (+2 more)

### Community 70 - "ai"
Cohesion: 0.22
Nodes (8): build, restart, volumes, services, ai, volumes, dbdata, models

### Community 71 - "web"
Cohesion: 0.22
Nodes (9): condition, condition, ai, db, web, build, depends_on, ports (+1 more)

### Community 72 - "db"
Cohesion: 0.22
Nodes (9): environment, image, ports, restart, volumes, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+1 more)

### Community 73 - "environment"
Cohesion: 0.25
Nodes (8): environment, AI_MAX_PARALLEL, AI_TOKEN, AUTO_DOWNLOAD, MAX_SOURCES, MODELS_DIR, RTSP_TRANSPORT, STREAM_FPS

### Community 74 - "gpu.sh"
Cohesion: 0.68
Nodes (7): compose(), running(), setting(), gpu.sh script, start(), status(), stop_ai()

### Community 75 - "make_plates.py"
Cohesion: 0.52
Nodes (4): car_scene(), font(), moto_scene(), plate()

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
Cohesion: 0.29
Nodes (6): AI Camera Analytics: bảo mật và pháp lý, Cập nhật sau khi sửa (2026-12-24), Giấy phép, Phụ thuộc, v2 (2026-12-25): CHƯA rà bảo mật độc lập, Đã kiểm tra

### Community 81 - "4. Tiêu chí nghiệm thu"
Cohesion: 0.33
Nodes (6): 4. Tiêu chí nghiệm thu, Later (ghi lại, không làm đêm nay), M1. Song ngữ và Vercel, M2. Cửa, kiosk, chống giả mạo, M3. Đăng ký vào cửa, quyền theo cửa, khách, M4. Tín hiệu mở cửa, chấm công, cảnh báo

### Community 82 - "dotenv"
Cohesion: 0.33
Nodes (4): dotenv@18.0.10, prisma@7.10.1, dotenv, prisma

### Community 83 - "Cách chạy"
Cohesion: 0.33
Nodes (6): 1. Tạo file cấu hình, 2. Khởi động, 3. Thử nhanh, Cách chạy, Lệnh thường dùng, Yêu cầu

### Community 84 - "rtsp-demo"
Cohesion: 0.40
Nodes (5): image, profiles, restart, volumes, rtsp-demo

### Community 85 - "Chạy bằng GPU"
Cohesion: 0.40
Nodes (5): Chạy bằng GPU, Linux có GPU NVIDIA (CUDA + NVDEC): CHƯA CHẠY THỬ, macOS Apple Silicon (AI chạy ngoài Docker), Số đo (26/12/2026, Mac Apple Silicon 10 CPU), Windows (DirectML + DXVA2, `scripts/local.ps1`)

### Community 86 - "AI Camera Analytics: thiết kế giao diện"
Cohesion: 0.40
Nodes (4): AI Camera Analytics: thiết kế giao diện, Phong cách, Sơ đồ màn hình, Trạng thái bắt buộc ở mỗi màn

### Community 88 - "cosine"
Cohesion: 1.00
Nodes (3): strangerAt(), total(), cosine()

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AI Camera Analytics: bảo mật và pháp lý` connect `AI Camera Analytics: bảo mật và pháp lý` to `engines.py`, `db.ts`, `retention.ts`?**
  _High betweenness centrality (0.322) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `requirePermission()` (e.g. with `Hợp đồng trong web` and `Chưa test được`) actually correct?**
  _`requirePermission()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `requirePermission` be split into smaller, more focused modules?**
  _Cohesion score 0.07459207459207459 - nodes in this community are weakly interconnected._
- **Why does `_reject_external_data()` connect `engines.py` to `AI Camera Analytics: bảo mật và pháp lý`?**
  _High betweenness centrality (0.293) - this node is a cross-community bridge._
- **Should `test_tracking.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06288568909785483 - nodes in this community are weakly interconnected._
- **Why does `purgeOld()` connect `retention.ts` to `AI Camera Analytics: bảo mật và pháp lý`?**
  _High betweenness centrality (0.185) - this node is a cross-community bridge._
- **Should `enrollment.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05441400304414003 - nodes in this community are weakly interconnected._
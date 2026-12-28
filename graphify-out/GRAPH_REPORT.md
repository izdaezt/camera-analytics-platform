# Graph Report - AI Camera Analytics Platform  (2026-12-28)

## Corpus Check
- 297 files · ~167,508 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 6, .example 1, .nvidia 1)

## Summary
- 2392 nodes · 7415 edges · 111 communities (102 shown, 9 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d696a5c5`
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
- webhook.ts
- audit
- qa-detect.spec.ts
- time.ts
- live-monitor.tsx
- qa-v2.spec.ts
- qa-live.spec.ts
- dialog.tsx
- door-access.ts
- Kết quả đợt v1 (2026-12-24)
- app-shell.tsx
- forms.tsx
- UserError
- sources.py
- environment
- kiosk.tsx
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
- seed.ts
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
- registry.py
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
- helpers.ts
- analyze/route.ts
- enrollment-rules.ts
- door-hooks.ts
- test_liveness_crop_matches_source
- client.tsx
- ops.test.ts
- monitor-data.ts
- AI Camera Analytics: tiến độ
- people.ts
- __init__.py
- upload/route.ts
- attendance/export/route.ts
- QA quy tắc v2: AC39-AC54
- eachFrame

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
10. `parse()` - 40 edges

## Surprising Connections (you probably didn't know these)
- `Chưa test được` --references--> `requirePermission()`  [INFERRED]
  docs/QA-RULES.md → src/lib/auth.ts
- `Theo AC` --references--> `raiseAlert()`  [INFERRED]
  docs/QA-RULES.md → src/lib/alerts.ts
- `Bug` --references--> `eventLabel()`  [INFERRED]
  docs/STATUS.md → src/i18n/messages/common.ts
- `Bug` --references--> `onDoorEvent()`  [INFERRED]
  docs/STATUS.md → src/lib/door-hooks.ts
- `Route (Backend)` --references--> `ActionResult`  [INFERRED]
  docs/ARCHITECTURE.md → src/lib/contracts.ts

## Import Cycles
- 2-file cycle: `src/lib/enrollment-retention.ts -> src/lib/retention.ts -> src/lib/enrollment-retention.ts`

## Communities (111 total, 9 thin omitted)

### Community 0 - "requirePermission"
Cohesion: 0.05
Nodes (117): Bug, config, next, dynamic, AlertsPage(), table(), typeName(), AttendancePage() (+109 more)

### Community 1 - "test_tracking.py"
Cohesion: 0.06
Nodes (59): Streams, center(), contained(), distance(), exited(), expired(), greedy(), iou() (+51 more)

### Community 2 - "enrollment.ts"
Cohesion: 0.09
Nodes (34): JoinPage(), modelThresholds(), collectFaces(), approveRequest(), createInvite(), departmentSchema, findInvite(), grantDoor() (+26 more)

### Community 3 - "engines.py"
Cohesion: 0.06
Nodes (20): ArcFaceEmbedder, _dynamic_size(), FaceDetector, FaceEmbedder, LpdYunetPlateDetector, _nms(), _on_directml(), _options() (+12 more)

### Community 4 - "helpers.ts"
Cohesion: 0.10
Nodes (20): fakeCamera(), invite(), phone(), sql, url(), warped(), blankId, enter() (+12 more)

### Community 5 - "20261224000000_init/migration.sql"
Cohesion: 0.06
Nodes (58): "AuditLog", AuditLog_createdAt_idx, "Camera", Camera_name_key, "CrowdSample", CrowdSample_cameraId_createdAt_idx, CrowdSample_createdAt_idx, "Event" (+50 more)

### Community 6 - "db.ts"
Cohesion: 0.19
Nodes (25): dynamic, GET(), dynamic, GET(), dynamic, GET(), dynamic, GET() (+17 more)

### Community 7 - "main.py"
Cohesion: 0.06
Nodes (19): translate(), decode_image(), create_app(), _api_error(), frame(), _http(), _invalid(), lifespan() (+11 more)

### Community 8 - "Source"
Cohesion: 0.06
Nodes (13): build_url(), Config, media_time(), Playout, Source, Sources, test_bunched_source_plays_smoothly(), test_detect_off_keeps_video_without_running_model() (+5 more)

### Community 9 - "Registry"
Cohesion: 0.11
Nodes (13): Part, Spec, ApiError, _copy_checked(), extract_member(), _read_json(), Registry, _write_json() (+5 more)

### Community 10 - "useT"
Cohesion: 0.14
Nodes (41): CameraDialog(), DeleteCameraButton(), SourceFields(), CameraGroupDialog(), DeleteCameraGroupButton(), ActivationDialog(), ActivationPanel(), DoorDialog() (+33 more)

### Community 11 - "test_device.py"
Cohesion: 0.08
Nodes (12): resolve(), providers(), resolve(), Session, test_decode_choice(), test_device_choice_falls_back_to_cpu(), test_directml_on_windows(), test_directml_runs_one_at_a_time() (+4 more)

### Community 12 - "bench_device.py"
Cohesion: 0.15
Nodes (12): background(), demo_frame(), paste(), person(), pillar(), walk(), calls(), difference() (+4 more)

### Community 13 - "test_sources.py"
Cohesion: 0.06
Nodes (20): auto(), use(), client(), counted(), FakeCapture, following_frames(), put(), src() (+12 more)

### Community 14 - "webhook.ts"
Cohesion: 0.15
Nodes (14): blocked, checkUrl(), COMMAND_TTL_MS, Command, global6, isPublicAddress(), isTrustedHost(), postSigned() (+6 more)

### Community 15 - "audit"
Cohesion: 0.27
Nodes (23): v4: camera RTSP, nhóm, đếm lượt người, deleteCamera(), deleteCameraGroup(), encrypt(), refresh(), saveCamera(), saveCameraGroup(), createActivation() (+15 more)

### Community 16 - "qa-detect.spec.ts"
Cohesion: 0.11
Nodes (28): login(), replay(), LR, captureSave(), detectOf(), dialogOf(), one(), Options (+20 more)

### Community 17 - "time.ts"
Cohesion: 0.23
Nodes (17): GET(), stamp(), AttendanceParams, getAttendance(), text(), parseLocalDateTime(), read(), personSchema (+9 more)

### Community 18 - "live-monitor.tsx"
Cohesion: 0.10
Nodes (32): Phần dùng chung đã có, các module chỉ gọi, FaceCapture(), addPhotos(), addVideo(), Banner(), Kiosk(), hold(), loop() (+24 more)

### Community 19 - "qa-v2.spec.ts"
Cohesion: 0.13
Nodes (9): fakeCamera(), createDoor(), device(), lastEvent(), relayAllowed, rows(), run, startRelay() (+1 more)

### Community 20 - "qa-live.spec.ts"
Cohesion: 0.09
Nodes (26): addGroup(), box(), boxError(), Cam, camera(), compose(), connectedLines(), demoCamera() (+18 more)

### Community 21 - "dialog.tsx"
Cohesion: 0.25
Nodes (13): PeopleLog(), load(), show(), Sighting, Dialog(), DialogContent(), DialogDescription(), DialogFooter() (+5 more)

### Community 22 - "door-access.ts"
Cohesion: 0.36
Nodes (6): canEnterDoor(), no(), DoorVerdict, REASON_CODES, ReasonCode, UnlockResult

### Community 23 - "Kết quả đợt v1 (2026-12-24)"
Cohesion: 0.06
Nodes (33): AC05 quá 120 giây khi tải lên (đã tìm ra, lỗi của test), AC77 (cấu hình hình 25, nhận diện 10), AI Camera Analytics: kết quả test, Bổ sung 25/12/2026: chọn nhóm, nhân bản, hình trực tiếp, tốc độ khung (AC73-AC78), Chưa kiểm, Chưa kiểm, Chưa kiểm, Chưa kiểm (+25 more)

### Community 24 - "app-shell.tsx"
Cohesion: 0.13
Nodes (25): ErrorPage(), AppLayout(), LoginPage(), AppShell(), Brand(), NAV, Nav(), ShellUser (+17 more)

### Community 25 - "forms.tsx"
Cohesion: 0.15
Nodes (20): class-variance-authority, cn, radix-ui, react, ConfirmButton(), WebhookPanel(), AlertTitle(), alertVariants (+12 more)

### Community 26 - "UserError"
Cohesion: 0.23
Nodes (16): deleteRole(), refresh(), saveRole(), deleteUser(), refresh(), saveUser(), Actor, assertCanDeleteRole() (+8 more)

### Community 27 - "sources.py"
Cohesion: 0.09
Nodes (16): alias(), encode(), open_capture(), open_decoder(), opencv_transport(), parse_aliases(), probe_udp(), run() (+8 more)

### Community 28 - "environment"
Cohesion: 0.07
Nodes (30): ADMIN_EMAIL, ADMIN_PASSWORD, AI_URL, ALERT_WEBHOOK_SECRET, ALERT_WEBHOOK_URL, APP_TIMEZONE, APP_URL, ATTENDANCE_RETENTION_DAYS (+22 more)

### Community 29 - "kiosk.tsx"
Cohesion: 0.27
Nodes (9): ActivatePage(), dynamic, KioskPage(), metadata, Activate(), View, KioskShell(), doorsMessages (+1 more)

### Community 30 - "ai.ts"
Cohesion: 0.20
Nodes (19): activateModel(), deleteModel(), downloadModel(), modelAction(), modelIdSchema, Reply, activeEmbedModel(), aiActivateModel() (+11 more)

### Community 31 - "face-quality.ts"
Cohesion: 0.13
Nodes (23): Checked, sleep(), inspectPhoto(), measure(), ENROLL_MAX_PHOTOS, HeadPose, headPose(), IDEAL (+15 more)

### Community 32 - "test_api.py"
Cohesion: 0.11
Nodes (20): analyze(), client(), cosine(), empty(), png(), run(), test_arcface_matching(), test_bad_inputs() (+12 more)

### Community 33 - "enrollments.ts"
Cohesion: 0.18
Nodes (20): lucide-react, approveRequest(), createInvite(), grantAccess(), InviteResult, refresh(), rejectRequest(), revokeAccess() (+12 more)

### Community 34 - "qa-v4.spec.ts"
Cohesion: 0.09
Nodes (12): dir, Model, compose(), dialogOf(), editCamera(), ensureSetup(), evidence, LONG (+4 more)

### Community 35 - "analyze.ts"
Cohesion: 0.13
Nodes (17): AiAnalyze, AnalyzeDeps, analyzeFrame(), defaultDeps, FrameInput, decidePerson(), decideVehicle(), denied() (+9 more)

### Community 36 - "kiosk.ts"
Cohesion: 0.11
Nodes (27): ACTIVATION_MS, advance(), CHALLENGE_MS, ChallengeState, conclude(), createChallenge(), denyKey(), detect() (+19 more)

### Community 37 - "liveness.test.ts"
Cohesion: 0.14
Nodes (18): LivenessConfig, Observation, PassiveConfig, PassiveMode, Pose, Progress, startProgress(), Step (+10 more)

### Community 38 - "models-board.tsx"
Cohesion: 0.15
Nodes (25): reembedFaces(), reembedInfo(), reply(), DoorsPage(), ChartCard(), DashboardCharts(), Row, Series (+17 more)

### Community 39 - "detect-toggle.spec.ts"
Cohesion: 0.24
Nodes (7): dialogOf(), expectViewOnly(), run, save(), setDetect(), tile(), toggle()

### Community 40 - "monitor-board.tsx"
Cohesion: 0.23
Nodes (13): Listener, LiveFeed, LiveFrame, read(), sleep(), useLiveFeed(), RtspView(), Boxes() (+5 more)

### Community 41 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 42 - "seed.ts"
Cohesion: 0.31
Nodes (6): db, main(), seedDemo(), stableUuidv7(), DEFAULT_ROLES, addDays()

### Community 43 - "forms.ts"
Cohesion: 0.10
Nodes (21): insertCamera(), zod, secretOf(), split(), decryptSecret(), encryptSecret(), key(), cameraGroupSchema (+13 more)

### Community 44 - "lib/monitor.ts"
Cohesion: 0.13
Nodes (21): aiAnalyze(), aiPutSources(), AiSighting, AiSource, aiSourceFrame(), AiSourceStatus, aiSourceStream(), endpoint() (+13 more)

### Community 45 - "qa-rules-v2.spec.ts"
Cohesion: 0.06
Nodes (27): db, received, relay, db, ids, names, viewer, db (+19 more)

### Community 46 - "localDate"
Cohesion: 0.11
Nodes (14): localDate(), empty, group, rtsp, run, web, total(), db (+6 more)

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
Cohesion: 0.15
Nodes (8): chosen(), cleanup(), doors, faceCount(), fillJoin(), makeDoor(), query(), sql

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
Cohesion: 0.18
Nodes (12): dynamic, GET(), dynamic, register(), digest(), isCronCall(), db, globalForDb (+4 more)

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
Cohesion: 0.19
Nodes (12): CROWD_ALERT_SECONDS, CROWD_SAMPLE_SECONDS, DEDUPE_SECONDS, dedupeRule(), Detection, Extra, lock(), recordDetection() (+4 more)

### Community 62 - "package.json"
Cohesion: 0.15
Nodes (12): @prisma/client@7.10.1, react-dom@19.3.1, recharts@3.11.3, @tailwindcss/postcss@4.3.5, name, private, type, version (+4 more)

### Community 63 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, build:vercel, db:migrate, db:seed, dev, e2e, local (+5 more)

### Community 64 - "actions/ops.ts"
Cohesion: 0.40
Nodes (12): ackAlert(), attempt(), command(), findDoor(), newSecret(), remoteUnlock(), rotateWebhookSecret(), saveWebhook() (+4 more)

### Community 65 - "services"
Cohesion: 0.17
Nodes (11): profiles, condition, db, AI_URL, ports, services, ai, rtsp-demo (+3 more)

### Community 66 - "README.md"
Cohesion: 0.17
Nodes (6): AI Camera Analytics: bàn giao (v4), Chưa làm, hạn chế, rủi ro, Dùng ngay, Hướng dẫn theo việc, Đã làm được, Đề xuất bản sau

### Community 67 - "actions/auth.ts"
Cohesion: 0.23
Nodes (13): credentials, login(), logout(), checkPassword(), createSession(), CurrentUser, destroySession(), DUMMY_HASH (+5 more)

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

### Community 75 - "registry.py"
Cohesion: 0.09
Nodes (11): filename(), clean_name(), digest(), main(), wanted(), car_scene(), font(), moto_scene() (+3 more)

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

### Community 96 - "helpers.ts"
Cohesion: 0.17
Nodes (20): dialogOf(), save(), confirmDelete(), createCamera(), deleteCamera(), deleteTestPeople(), ensurePlate(), localTime() (+12 more)

### Community 97 - "analyze/route.ts"
Cohesion: 0.18
Nodes (16): dynamic, POST(), dynamic, POST(), dynamic, POST(), dynamic, POST() (+8 more)

### Community 98 - "enrollment-rules.ts"
Cohesion: 0.17
Nodes (17): time(), approveSchema(), blank(), id, INVITE_HOURS, inviteSchema, InviteState, JOIN_LIMIT (+9 more)

### Community 99 - "door-hooks.ts"
Cohesion: 0.23
Nodes (14): ALERT_TYPES, ALERT_WINDOW_MS, AlertType, DENIED_LIMIT, raiseAlert(), alertTypes(), deniedRepeatedly(), Door (+6 more)

### Community 100 - "test_liveness_crop_matches_source"
Cohesion: 0.15
Nodes (5): liveness_crop(), LivenessEnsemble, test_liveness_crop_matches_source(), Fake, make()

### Community 101 - "client.tsx"
Cohesion: 0.18
Nodes (11): next-themes, sonner, inter, metadata, RootLayout(), Toaster(), LocaleContext, LocaleProvider() (+3 more)

### Community 102 - "ops.test.ts"
Cohesion: 0.21
Nodes (10): AttendanceOptions, AttendanceRow, buildAttendance(), dateRange(), Direction, MAX_RANGE_DAYS, Pass, workTime() (+2 more)

### Community 103 - "monitor-data.ts"
Cohesion: 0.24
Nodes (9): Locale, ERRORS_EN, translateError(), monitorStatus(), sourceError(), SourceState, sourceState(), sourceStates() (+1 more)

### Community 104 - "AI Camera Analytics: tiến độ"
Cohesion: 0.17
Nodes (11): 2026-12-26: video RTSP giật, 2026-12-27: chạy không Docker, lịch sử lượt người, GPU, 2026-12-27 (tối): lịch sử đếm người và GPU đợt 2, 2026-12-28: bộ E2E và phép đo, 2026-12-28: rà soát toàn bộ UI/UX, backend, bảo mật, AI Camera Analytics: tiến độ, Backlog (lát dọc), Bug (+3 more)

### Community 105 - "people.ts"
Cohesion: 0.40
Nodes (9): addFaces(), refresh(), savePerson(), CollectError, facesFromPhotos(), MESSAGES, photosFrom(), requireMinPhotos() (+1 more)

### Community 106 - "__init__.py"
Cohesion: 0.36
Nodes (4): check(), expect(), _fail(), _reject_external_data()

### Community 107 - "upload/route.ts"
Cohesion: 0.36
Nodes (7): dynamic, fail(), POST(), aiUploadModel(), checkModelUpload(), MAX_MODEL_BYTES, TASKS

### Community 108 - "attendance/export/route.ts"
Cohesion: 0.48
Nodes (5): dynamic, GET(), formatMinutes(), csvCell(), toCsv()

### Community 109 - "QA quy tắc v2: AC39-AC54"
Cohesion: 0.40
Nodes (4): Chưa test được, Nhận xét (chưa tính là bug, cần PM quyết), QA quy tắc v2: AC39-AC54, Theo AC

## Knowledge Gaps
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AI Camera Analytics: bảo mật và pháp lý` connect `AI Camera Analytics: bảo mật và pháp lý` to `retention.ts`, `__init__.py`, `upload/route.ts`?**
  _High betweenness centrality (0.316) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `requirePermission()` (e.g. with `Hợp đồng trong web` and `Chưa test được`) actually correct?**
  _`requirePermission()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `requirePermission` be split into smaller, more focused modules?**
  _Cohesion score 0.054855551688130874 - nodes in this community are weakly interconnected._
- **Why does `_reject_external_data()` connect `__init__.py` to `AI Camera Analytics: bảo mật và pháp lý`?**
  _High betweenness centrality (0.295) - this node is a cross-community bridge._
- **Should `test_tracking.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06288568909785483 - nodes in this community are weakly interconnected._
- **Why does `purgeOld()` connect `retention.ts` to `requirePermission`, `AI Camera Analytics: bảo mật và pháp lý`?**
  _High betweenness centrality (0.187) - this node is a cross-community bridge._
- **Should `enrollment.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09103840682788052 - nodes in this community are weakly interconnected._
// Hợp đồng giữa giao diện và server. Chỉ phiên chính sửa file này.
import type { AccessStatus, Decision, EventSource, EventType, Liveness } from "@/generated/prisma/enums";
import type { ReasonCode } from "./door-types";
import type { Permission } from "./permissions";

export type Box = [number, number, number, number]; // x, y, w, h chuẩn hoá 0..1
export type Feature = "face" | "plate" | "crowd";
export type ModelTask = "face_detect" | "face_embed" | "person_detect" | "plate_detect" | "plate_ocr" | "face_liveness";

export type ModelInfo = {
  id: string; task: ModelTask; name: string; description: string; license: string; sizeBytes: number;
  installed: boolean; active: boolean; builtin: boolean; downloading: boolean; progress: number; error: string | null;
  locked?: boolean; // dịch vụ AI serverless: không đổi được model lúc chạy
  threshold?: number | null; // chỉ model nhúng mặt: ngưỡng khớp cosine
};

export type AnalyzeResult = {
  width: number; height: number;
  faces: { box: Box; decision: Decision; name: string | null; code: string | null; similarity: number | null; reason: string | null }[];
  plates: { box: Box; text: string; score: number; decision: Decision; ownerName: string | null; reason: string | null }[];
  crowd: null | { count: number; boxes: { box: Box; trackId: number }[]; in: number; out: number; threshold: number; alert: boolean };
  unavailable: Feature[];
  newEvents: number;
  tookMs: number;
};

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

export type CameraRow = { id: string; name: string; location: string; crowdThreshold: number; linePosition: number | null; active: boolean; detect: boolean };
export type MonitorCamera = { id: string; name: string; location: string; crowdThreshold: number; source: "BROWSER" | "RTSP"; detect: boolean };
export type MonitorStatus = {
  cameras: (MonitorCamera & {
    total: number; // lượt người, xe máy, xe đạp hôm nay
    vehicles: number; // lượt ô tô, xe buýt, xe tải hôm nay
    state: "connecting" | "running" | "error" | "paused" | null; // null = camera webcam, máy chủ không đọc
    error: string | null;
    count: number | null; // số người máy chủ đang thấy; null = không biết
  })[];
  alerts: { id: string; cameraName: string; label: string; time: string; hasSnapshot: boolean }[];
};
export type PersonRow = {
  id: string; code: string; name: string; department: string; active: boolean;
  validFrom: Date | null; validUntil: Date | null; accessStart: string | null; accessEnd: string | null;
  consentAt: Date; faceCount: number; staleFaces: boolean; // staleFaces: không mẫu nào thuộc model nhúng đang dùng
};
export type PersonDetail = PersonRow & { faces: { id: string; modelId: string; createdAt: Date }[] };
export type VehicleRow = {
  id: string; plate: string; ownerName: string; personId: string | null; type: string; status: AccessStatus; validUntil: Date | null; createdAt: Date;
};
export type EventRow = {
  id: string; type: EventType; decision: Decision; cameraName: string | null; label: string;
  score: number | null; count: number | null; inCount: number; outCount: number; hasSnapshot: boolean; createdAt: Date;
  doorName: string | null; source: EventSource; reasonCode: ReasonCode | null; liveness: Liveness | null;
  livenessScore: number | null; // chống giả mạo thụ động, 0..1 = khả năng là người thật
};
export type EventFilter = { type?: EventType; decision?: Decision; cameraId?: string; from?: string; to?: string; page?: number }; // from/to: YYYY-MM-DD theo APP_TIMEZONE
export type DashboardData = {
  today: { faces: number; plates: number; denied: number; alerts: number; peopleIn: number; peopleOut: number };
  hourly: { hour: string; face: number; plate: number; crowd: number }[]; // 24 giờ hôm nay, "00".."23"
  daily: { date: string; granted: number; denied: number; unknown: number }[]; // 7 ngày, "dd/MM"
  crowd: { time: string; count: number }[]; // 60 phút gần nhất, "HH:mm", max mỗi phút
  recent: EventRow[]; // 8 sự kiện mới nhất
  registered: { people: number; vehicles: number; cameras: number };
  aiOnline: boolean;
};
export type UserRow = { id: string; email: string; name: string; active: boolean; roleId: string; roleName: string; createdAt: Date };
export type RoleRow = { id: string; name: string; system: boolean; permissions: Permission[]; userCount: number };

/*
Truy vấn đọc: src/lib/queries.ts (Backend viết). Hàm KHÔNG tự kiểm tra quyền: trang gọi requirePermission trước.
  getDashboard(): Promise<DashboardData>
  listCameras(opts?: { activeOnly?: boolean }): Promise<CameraRow[]>
  listPeople(opts: { q?: string; page?: number }): Promise<Page<PersonRow>>
  getPerson(id: string): Promise<PersonDetail | null>
  listVehicles(opts: { q?: string; page?: number }): Promise<Page<VehicleRow>>
  listEvents(filter: EventFilter): Promise<Page<EventRow>>
  listUsers(): Promise<UserRow[]>
  listRoles(): Promise<RoleRow[]>
  listModels(): Promise<ModelInfo[] | null>   // null = dịch vụ AI không trả lời

Server action ("use server", tự kiểm tra quyền, validate bằng zod, gọi revalidatePath, trả ActionResult).
Action nhận form có chữ ký (prev: ActionResult | null, form: FormData); có field "id" thì là sửa.
Checkbox gửi "on"; ô trống nghĩa là null.
  src/app/actions/people.ts:   savePerson  (code,name,department,active,validFrom,validUntil (YYYY-MM-DD),accessStart,accessEnd,consent; khi tạo mới có thể kèm nhiều "photos": File)
                               addFaces (personId, photos: File[])
                               deleteFace(id: string): Promise<ActionResult>
                               deletePerson(id: string): Promise<ActionResult>
  src/app/actions/vehicles.ts: saveVehicle (plate,ownerName,personId,type,status,validUntil), deleteVehicle(id)
  src/app/actions/cameras.ts:  saveCamera (name,location,crowdThreshold,linePosition (0..1, trống = tắt),active,detect), deleteCamera(id),
                              setCameraPaused(id, paused), setGroupPaused(groupId, paused)
  src/app/actions/nx.ts:       sendNxTestEvent (sightingId,types: nhiều giá trị notification|bookmark|object|event,level red|yellow|green,title,description,time YYYY-MM-DDTHH:mm:ss; trả {ok,results:[{type,error?}]}), getNxCameras()
  src/app/actions/users.ts:    saveUser (email,name,roleId,active,password: bắt buộc khi tạo, ≥ 8 ký tự; trống khi sửa = giữ nguyên), deleteUser(id)
  src/app/actions/roles.ts:    saveRole (name, permissions: nhiều giá trị), deleteRole(id)
  src/app/actions/models.ts:   downloadModel(id), activateModel(id), deleteModel(id)
Đăng nhập/đăng xuất: src/app/actions/auth.ts.
next.config đặt serverActions.bodySizeLimit = 4mb (giới hạn thân request của Vercel là 4,5 MB): trình duyệt thu nhỏ ảnh trước khi gửi.
*/

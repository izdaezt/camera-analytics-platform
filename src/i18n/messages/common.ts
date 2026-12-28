// Từ điển dùng chung: menu, khung app, trạng thái, loại sự kiện, lý do, quyền, nút chung.
import type { Decision, EventSource, EventType, Liveness } from "@/generated/prisma/enums";
import type { ReasonCode } from "@/lib/door-types";
import { PERMISSIONS } from "@/lib/permissions";
import { defineMessages, type Translate } from "../core";

export const common = defineMessages({
  vi: {
    "nav.dashboard": "Dashboard",
    "nav.live": "Giám sát",
    "nav.demo": "Demo nhận diện",
    "nav.people": "Khuôn mặt",
    "nav.vehicles": "Biển số",
    "nav.events": "Sự kiện",
    "nav.doors": "Cửa",
    "nav.enrollments": "Đăng ký chờ duyệt",
    "nav.attendance": "Chấm công",
    "nav.alerts": "Cảnh báo",
    "nav.cameras": "Camera",
    "nav.models": "Model",
    "nav.users": "Người dùng",
    "nav.roles": "Vai trò",
    "shell.mainMenu": "Menu chính",
    "shell.openMenu": "Mở menu",
    "shell.menu": "Menu",
    "shell.navigation": "Điều hướng",
    "shell.expand": "Mở rộng thanh bên",
    "shell.collapse": "Thu gọn thanh bên",
    "shell.logout": "Đăng xuất",
    "shell.theme": "Đổi giao diện sáng/tối",

    "decision.GRANTED": "Cho phép",
    "decision.DENIED": "Từ chối",
    "decision.UNKNOWN": "Không xác định",
    "decision.ALERT": "Cảnh báo",
    "decision.INFO": "Thông tin",
    "type.FACE": "Khuôn mặt",
    "type.PLATE": "Biển số",
    "type.CROWD": "Đông người",
    "type.LINE": "Qua vạch",
    "type.DOOR": "Vào cửa",
    "source.LIVE": "Trực tiếp",
    "source.UPLOAD": "Ảnh tải lên",
    "source.KIOSK": "Kiosk",
    "liveness.PASS": "Người thật: đạt",
    "liveness.FAIL": "Người thật: không đạt",
    "liveness.SKIPPED": "Không kiểm người thật",
    "reason.NO_MATCH": "Không khớp người nào",
    "reason.INACTIVE": "Đã bị khoá",
    "reason.NOT_YET_VALID": "Chưa đến ngày hiệu lực",
    "reason.EXPIRED": "Đã hết hạn",
    "reason.OUTSIDE_HOURS": "Ngoài giờ cho phép",
    "reason.NO_DOOR_ACCESS": "Không có quyền vào cửa này",
    "reason.DOOR_DISABLED": "Cửa đang tắt",
    "reason.LIVENESS_FAILED": "Không qua kiểm tra người thật",
    "reason.MULTIPLE_FACES": "Nhiều khuôn mặt",
    "reason.NO_FACE": "Không thấy khuôn mặt",
    "reason.LOCKED": "Cửa đang tạm khoá",
    "reason.AMBIGUOUS_MATCH": "Giống hai hồ sơ, không phân biệt được (kiểm tra người đăng ký trùng)",

    "role.admin": "Quản trị",
    "role.operator": "Vận hành",
    "role.viewer": "Xem báo cáo",
    "vehicle.car": "Ô tô",
    "vehicle.motorbike": "Xe máy",
    "vehicle.truck": "Xe tải",
    "vehicle.other": "Khác",

    "label.unknown": "Không xác định",
    "label.deletedPerson": "Người đã xoá",
    "label.crowd": "Đông người: {count}",
    "label.line": "Vào {in}, ra {out}",

    save: "Lưu",
    saved: "Đã lưu",
    sending: "Đang gửi...",
    cancel: "Huỷ",
    close: "Đóng",
    delete: "Xoá",
    deleted: "Đã xoá",
    requiredNote: "Ô có dấu * là bắt buộc.",
    networkError: "Không gửi được tới máy chủ. Thử lại.",
    search: "Tìm",
    clearFilter: "Bỏ lọc",
    pagination: "Phân trang",
    pageInfo: "Tổng {total} · Trang {page}/{pages}",
    prevPage: "Trang trước",
    nextPage: "Trang sau",
    loading: "Đang tải",
    retry: "Thử lại",
    active: "Đang hoạt động",
    locked: "Đã khoá",
    unlimited: "Không giới hạn",
    actions: "Thao tác",
    status: "Trạng thái",
  },
  en: {
    "nav.dashboard": "Dashboard",
    "nav.live": "Live monitor",
    "nav.demo": "Recognition demo",
    "nav.people": "Faces",
    "nav.vehicles": "Plates",
    "nav.events": "Events",
    "nav.doors": "Doors",
    "nav.enrollments": "Enrollment requests",
    "nav.attendance": "Attendance",
    "nav.alerts": "Alerts",
    "nav.cameras": "Cameras",
    "nav.models": "Models",
    "nav.users": "Users",
    "nav.roles": "Roles",
    "shell.mainMenu": "Main menu",
    "shell.openMenu": "Open menu",
    "shell.menu": "Menu",
    "shell.navigation": "Navigation",
    "shell.expand": "Expand sidebar",
    "shell.collapse": "Collapse sidebar",
    "shell.logout": "Sign out",
    "shell.theme": "Toggle light/dark theme",

    "decision.GRANTED": "Granted",
    "decision.DENIED": "Denied",
    "decision.UNKNOWN": "Unknown",
    "decision.ALERT": "Alert",
    "decision.INFO": "Info",
    "type.FACE": "Face",
    "type.PLATE": "Plate",
    "type.CROWD": "Crowding",
    "type.LINE": "Line crossing",
    "type.DOOR": "Door entry",
    "source.LIVE": "Live",
    "source.UPLOAD": "Uploaded image",
    "source.KIOSK": "Kiosk",
    "liveness.PASS": "Liveness: passed",
    "liveness.FAIL": "Liveness: failed",
    "liveness.SKIPPED": "Liveness not checked",
    "reason.NO_MATCH": "No matching person",
    "reason.INACTIVE": "Access locked",
    "reason.NOT_YET_VALID": "Not yet valid",
    "reason.EXPIRED": "Expired",
    "reason.OUTSIDE_HOURS": "Outside allowed hours",
    "reason.NO_DOOR_ACCESS": "No access to this door",
    "reason.DOOR_DISABLED": "Door is disabled",
    "reason.LIVENESS_FAILED": "Liveness check failed",
    "reason.MULTIPLE_FACES": "Multiple faces",
    "reason.NO_FACE": "No face found",
    "reason.LOCKED": "Door temporarily locked",
    "reason.AMBIGUOUS_MATCH": "Matches two profiles too closely (check for duplicate registrations)",

    "role.admin": "Administrator",
    "role.operator": "Operator",
    "role.viewer": "Report viewer",
    "vehicle.car": "Car",
    "vehicle.motorbike": "Motorbike",
    "vehicle.truck": "Truck",
    "vehicle.other": "Other",

    "label.unknown": "Unknown",
    "label.deletedPerson": "Deleted person",
    "label.crowd": "Crowding: {count}",
    "label.line": "In {in}, out {out}",

    save: "Save",
    saved: "Saved",
    sending: "Sending...",
    cancel: "Cancel",
    close: "Close",
    delete: "Delete",
    deleted: "Deleted",
    requiredNote: "Fields marked * are required.",
    networkError: "Could not reach the server. Try again.",
    search: "Search",
    clearFilter: "Clear filter",
    pagination: "Pagination",
    pageInfo: "{total} total · Page {page}/{pages}",
    prevPage: "Previous",
    nextPage: "Next",
    loading: "Loading",
    retry: "Try again",
    active: "Active",
    locked: "Locked",
    unlimited: "No limit",
    actions: "Actions",
    status: "Status",
  },
});

type CommonKey = keyof (typeof common)["vi"];
export type CommonT = Translate<CommonKey>;

// Thiếu nhãn cho một giá trị enum hay mã lý do thì typecheck lỗi ở đây.
type Required =
  | `decision.${Decision}`
  | `type.${EventType}`
  | `source.${EventSource}`
  | `liveness.${Liveness}`
  | `reason.${ReasonCode}`;
true satisfies Required extends CommonKey ? true : never;

export const permissionNames = defineMessages({
  vi: PERMISSIONS,
  en: {
    "dashboard.view": "View dashboard",
    "live.face": "Live: face recognition",
    "live.plate": "Live: plate recognition",
    "live.crowd": "Live: people counting and crowd alerts",
    "faces.view": "View registered people",
    "faces.manage": "Register, edit and delete faces",
    "plates.view": "View plates",
    "plates.manage": "Add, edit and delete plates",
    "events.view": "View and export events",
    "cameras.manage": "Manage cameras",
    "models.manage": "Manage AI models",
    "users.manage": "Manage users and roles",
    "doors.manage": "Manage doors, kiosks and unlock devices",
    "enroll.approve": "Invite and approve door enrollment",
    "attendance.view": "View attendance",
  },
});

// Giá trị lưu trong DB bằng tiếng Việt (vai mặc định, loại xe): chỉ dịch lúc hiển thị.
const ROLE_KEYS: Record<string, CommonKey> = { "Quản trị": "role.admin", "Vận hành": "role.operator", "Xem báo cáo": "role.viewer" };
export const roleLabel = (name: string, t: CommonT) => (Object.hasOwn(ROLE_KEYS, name) ? t(ROLE_KEYS[name]) : name);

/** Tên tài khoản admin do seed đặt: chỉ dịch lúc hiển thị, dữ liệu giữ nguyên. */
export const userNameLabel = (name: string, t: CommonT) => (name === "Quản trị" ? t("role.admin") : name);

const VEHICLE_KEYS: Record<string, CommonKey> = { "Ô tô": "vehicle.car", "Xe máy": "vehicle.motorbike", "Xe tải": "vehicle.truck", "Khác": "vehicle.other" };
export const vehicleTypeLabel = (type: string, t: CommonT) => (Object.hasOwn(VEHICLE_KEYS, type) ? t(VEHICLE_KEYS[type]) : type);

/** Nhãn sự kiện lưu sẵn trong DB (tiếng Việt do hệ thống sinh) đổi theo ngôn ngữ; tên người giữ nguyên. */
export function eventLabel(e: { type: EventType; label: string; inCount: number; outCount: number }, t: CommonT) {
  if (e.type === "LINE") return t("label.line", { in: e.inCount, out: e.outCount });
  if (e.label === "Không xác định") return t("label.unknown");
  if (e.label === "Người đã xoá") return t("label.deletedPerson");
  const crowd = e.type === "CROWD" && /^Đông người: (.+)$/.exec(e.label);
  return crowd ? t("label.crowd", { count: crowd[1] }) : e.label;
}

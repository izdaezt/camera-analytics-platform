export const PERMISSIONS = {
  "dashboard.view": "Xem dashboard",
  "live.face": "Giám sát: nhận diện khuôn mặt",
  "live.plate": "Giám sát: nhận diện biển số",
  "live.crowd": "Giám sát: đếm người, cảnh báo đông",
  "faces.view": "Xem người đã đăng ký",
  "faces.manage": "Đăng ký, sửa, xoá khuôn mặt",
  "plates.view": "Xem biển số",
  "plates.manage": "Thêm, sửa, xoá biển số",
  "events.view": "Xem và xuất sự kiện",
  "cameras.manage": "Quản lý camera",
  "models.manage": "Quản lý model AI",
  "users.manage": "Quản lý người dùng và vai trò",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const DEFAULT_ROLES: { name: string; system: boolean; permissions: Permission[] }[] = [
  { name: "Quản trị", system: true, permissions: ALL_PERMISSIONS },
  {
    name: "Vận hành",
    system: false,
    permissions: ["dashboard.view", "live.face", "live.plate", "live.crowd", "faces.view", "faces.manage", "plates.view", "plates.manage", "events.view"],
  },
  { name: "Xem báo cáo", system: false, permissions: ["dashboard.view", "events.view"] },
];

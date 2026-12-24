// Kiểm tra quyền ngay tại trang và server action (requireUser / requireRole), không dựa vào việc ẩn nút.
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Permission } from "./permissions";
import { SESSION_COOKIE } from "./app";
import { db } from "./db";
import { tr } from "./errors-server";

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
// So mật khẩu cả khi không có user, để thời gian trả lời không lộ email nào tồn tại.
const DUMMY_HASH = bcrypt.hashSync("khong-co-user-nay", 12);

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export async function checkPassword(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  return ok && user?.active ? user : null;
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  await db.session.create({ data: { id: sha256(token), userId, expiresAt } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true" || Boolean(process.env.VERCEL), // Vercel luôn là HTTPS
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: sha256(token) } });
  store.delete(SESSION_COOKIE);
}

export async function getUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: sha256(token) },
    include: { user: { include: { role: true } } },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.active) return null;
  const { id, email, name, role } = session.user;
  return { id, email, name, roleName: role.name, permissions: role.permissions as Permission[] };
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

export const can = (user: CurrentUser, permission: Permission) => user.permissions.includes(permission);

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

// Dùng ở trang và server action. Thiếu quyền thì về /forbidden.
export async function requirePermission(permission: Permission) {
  const user = await requireUser();
  if (!can(user, permission)) redirect("/forbidden");
  return user;
}

// Dùng ở route API: trả Response 401/403 thay vì redirect.
export async function apiUser(permission?: Permission): Promise<CurrentUser | Response> {
  const user = await getUser();
  if (!user) return Response.json({ error: await tr("Chưa đăng nhập") }, { status: 401 });
  if (permission && !can(user, permission)) return Response.json({ error: await tr("Không đủ quyền") }, { status: 403 });
  return user;
}

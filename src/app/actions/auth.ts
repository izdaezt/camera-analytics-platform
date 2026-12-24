"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkPassword, createSession, destroySession } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { tr } from "@/lib/errors-server";
import { clearHits, hit } from "@/lib/rate";

const WINDOW_MS = 60_000;
const PER_EMAIL = 5;
const PER_IP = 60; // chặn dò nhiều email từ một máy, đủ rộng cho văn phòng dùng chung IP
const credentials = z.object({ email: z.email(), password: z.string().min(1).max(200) });

export async function login(_previous: { error: string }, form: FormData) {
  const parsed = credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: await tr("Email hoặc mật khẩu không đúng") };

  const { password } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  // Tính lượt thử trước khi so mật khẩu, để các yêu cầu song song không lọt qua giới hạn. Lưu trong DB.
  const ip = clientIp(await headers());
  if (!(await hit(`login:ip:${ip}`, PER_IP, WINDOW_MS)) || !(await hit(`login:email:${email}`, PER_EMAIL, WINDOW_MS))) {
    return { error: await tr("Thử sai quá nhiều lần, đợi một phút") };
  }
  const user = await checkPassword(email, password);
  if (!user) {
    return { error: await tr("Email hoặc mật khẩu không đúng") };
  }

  await clearHits(`login:email:${email}`);
  await createSession(user.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

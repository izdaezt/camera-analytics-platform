"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { checkPassword, createSession, destroySession } from "@/lib/auth";
import { createLimiter } from "@/lib/rate-limit";

const limiter = createLimiter(5, 60_000);
const credentials = z.object({ email: z.email(), password: z.string().min(1).max(200) });

export async function login(_previous: { error: string }, form: FormData) {
  const parsed = credentials.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Email hoặc mật khẩu không đúng" };

  const { password } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  if (limiter.blocked(email)) return { error: "Thử sai quá nhiều lần, đợi một phút" };

  // Tính lượt thử trước khi so mật khẩu, để các yêu cầu song song không lọt qua giới hạn.
  limiter.fail(email);
  const user = await checkPassword(email, password);
  if (!user) {
    return { error: "Email hoặc mật khẩu không đúng" };
  }

  limiter.reset(email);
  await createSession(user.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

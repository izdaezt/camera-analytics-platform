import { expect, type APIResponse, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { fixture, login, uid } from "./helpers";
import type { AnalyzeResult } from "../src/lib/contracts";

export const PASSWORD = "mat-khau-qa-12345";
export const ORIGIN = () => `http://localhost:${process.env.WEB_PORT ?? "3000"}`;

export async function makeCamera(page: Page, name: string, opts: { threshold?: number; line?: number | string; active?: boolean } = {}) {
  await page.goto("/cameras");
  await page.getByRole("button", { name: "Thêm camera" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên", exact: true }).fill(name);
  await dialog.getByLabel("Ngưỡng cảnh báo đông").fill(String(opts.threshold ?? 50));
  if (opts.line !== undefined) await dialog.getByLabel("Vạch đếm").fill(String(opts.line));
  if (opts.active === false) await dialog.getByRole("checkbox", { name: "Đang sử dụng" }).uncheck();
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

export async function cameraId(page: Page, name: string) {
  await page.goto("/events");
  const value = await page.getByLabel("Camera").locator("option", { hasText: name }).getAttribute("value");
  return value!;
}

export type Frame = { image: Buffer; cameraId: string; features: string; streamId?: string };
export const postFrame = (page: Page, f: Frame, origin: string | null = ORIGIN()): Promise<APIResponse> =>
  page.request.post("/api/analyze", {
    headers: origin ? { origin } : {},
    multipart: {
      image: { name: "f.jpg", mimeType: "image/jpeg", buffer: f.image },
      cameraId: f.cameraId,
      features: f.features,
      streamId: f.streamId ?? uid(),
    },
    timeout: 90_000,
  });

export async function analyzeOk(page: Page, f: Frame) {
  const response = await postFrame(page, f);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as AnalyzeResult;
}

/** Dòng CSV (đã bỏ tiêu đề) của một camera. */
export async function eventRows(page: Page, camera: string, type = "") {
  const response = await page.request.get(`/api/events/export?cameraId=${camera}${type ? `&type=${type}` : ""}`);
  expect(response.status()).toBe(200);
  return (await response.text()).trim().split("\r\n").slice(1);
}

/** Một người cắt từ people.jpg, đặt tại tâm x (0..1) trên nền xám. */
export async function walker(centers: number[]) {
  const person = await sharp(fixture("people.jpg")).extract({ left: 1025, top: 85, width: 245, height: 850 }).toBuffer();
  return Promise.all(
    centers.map((c) =>
      sharp({ create: { width: 1280, height: 939, channels: 3, background: "#808080" } })
        .composite([{ input: person, left: Math.round(c * 1280 - 122), top: 60 }])
        .jpeg({ quality: 90 })
        .toBuffer(),
    ),
  );
}

export const jpeg = (name: string) => sharp(fixture(name)).jpeg({ quality: 90 }).toBuffer();

export async function createRole(page: Page, name: string, permissions: string[]) {
  await page.goto("/roles");
  await page.getByRole("button", { name: "Thêm vai trò" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Tên vai trò" }).fill(name);
  for (const permission of permissions) await dialog.getByRole("checkbox", { name: permission, exact: true }).check();
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

export async function createUser(page: Page, email: string, role: string) {
  await page.goto("/users");
  await page.getByRole("button", { name: "Thêm người dùng" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Email" }).fill(email);
  await dialog.getByRole("textbox", { name: "Họ tên" }).fill("QA user");
  await dialog.getByLabel("Vai trò").selectOption({ label: role });
  await dialog.getByLabel(/^Mật khẩu/).fill(PASSWORD);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
}

export async function deleteUser(page: Page, email: string) {
  await page.goto("/users");
  await page.getByRole("button", { name: `Xoá ${email}`, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page.getByRole("cell", { name: email, exact: true })).toHaveCount(0);
}

export async function deleteRole(page: Page, name: string) {
  await page.goto("/roles");
  await page.getByRole("button", { name: `Xoá vai trò ${name}`, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Xoá", exact: true }).click();
  await expect(page.getByRole("button", { name: `Xoá vai trò ${name}`, exact: true })).toHaveCount(0);
}

export async function session(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await login(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/$/);
  return page;
}

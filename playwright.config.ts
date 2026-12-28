import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1, // chung một database nên chạy lần lượt
  forbidOnly: true,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.BASE_URL ?? `http://localhost:${process.env.WEB_PORT ?? "3000"}`,
    screenshot: "on",
    // Ghi trace làm mọi ca chậm thêm (bộ E2E sát giới hạn 1200 giây của verify.py). Cần lần lỗi: QA_TRACE=1.
    trace: process.env.QA_TRACE ? "retain-on-failure" : "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});

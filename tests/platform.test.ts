import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { translator } from "../src/i18n/core";
import { common, eventLabel, roleLabel } from "../src/i18n/messages/common";
import { ERRORS_EN, translateError } from "../src/i18n/messages/errors";
import { clientIp } from "../src/lib/client-ip";
import { isCronCall } from "../src/lib/cron";
import { errorMessage, UserError } from "../src/lib/errors";

test("cron: thiếu secret hoặc sai header thì từ chối", () => {
  assert.equal(isCronCall("Bearer abc", "abc"), true);
  assert.equal(isCronCall("Bearer abd", "abc"), false);
  assert.equal(isCronCall("abc", "abc"), false);
  assert.equal(isCronCall(null, "abc"), false);
  assert.equal(isCronCall("Bearer ", ""), false);
  assert.equal(isCronCall("Bearer undefined", undefined), false);
});

test("IP người gọi lấy từ header của proxy", () => {
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" })), "1.2.3.4");
  assert.equal(clientIp(new Headers({ "x-real-ip": "5.6.7.8", "x-forwarded-for": "1.2.3.4" })), "5.6.7.8");
  assert.equal(clientIp(new Headers()), "unknown");
});

test("lỗi và nhãn đổi theo ngôn ngữ, câu lạ và tên người giữ nguyên", () => {
  const error = new UserError("Ảnh {n}: không thấy khuôn mặt nào", 400, { n: 2 });
  assert.equal(error.message, "Ảnh 2: không thấy khuôn mặt nào");
  assert.equal(errorMessage(error, "en").message, "Photo 2: no face found");
  assert.equal(translateError("Câu riêng của module khác", "en"), "Câu riêng của module khác");
  assert.equal(translateError("toString", "en"), "toString");
  const t = translator(common, "en");
  assert.equal(roleLabel("Vận hành", t), "Operator");
  assert.equal(roleLabel("Bảo vệ ca đêm", t), "Bảo vệ ca đêm");
  assert.equal(eventLabel({ type: "CROWD", label: "Đông người: 7/5", inCount: 0, outCount: 0 }, t), "Crowding: 7/5");
  assert.equal(eventLabel({ type: "LINE", label: "Vào 2, ra 1", inCount: 2, outCount: 1 }, t), "In 2, out 1");
  assert.equal(eventLabel({ type: "FACE", label: "Nguyễn Văn An", inCount: 0, outCount: 0 }, t), "Nguyễn Văn An");
});

// Lỗi mới trong phần v1 mà chưa dịch thì test này báo.
test("mọi câu lỗi của phần v1 đều có bản tiếng Anh", () => {
  const files = [
    "src/lib/forms.ts", "src/lib/access-rules.ts", "src/lib/actor.ts", "src/lib/enroll.ts", "src/lib/images.ts", "src/lib/model-upload.ts",
    "src/lib/ai.ts", "src/lib/action.ts", "src/lib/decision.ts",
    "src/lib/nx.ts",
    ...["cameras", "vehicles", "people", "roles", "users", "nx"].map((name) => `src/app/actions/${name}.ts`),
  ];
  // Không phải câu báo lỗi: tên trường ghép vào câu, dòng log, nhãn lưu DB.
  const notMessages = new Set(["họ tên", "biển số", "tên chủ xe", "tên camera", "vai trò", "tên vai trò", "tiêu đề", "thời gian", "đọc ảnh:", "Người đã xoá"]);
  const missing: string[] = [];
  for (const file of files) {
    const code = readFileSync(file, "utf8").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
    for (const [, text] of code.matchAll(/"([^"\n]*)"/g)) {
      if (text.length > 5 && /[À-ỹ]/.test(text) && !notMessages.has(text) && !Object.hasOwn(ERRORS_EN, text)) missing.push(`${file}: ${text}`);
    }
  }
  assert.deepEqual(missing, []);
});

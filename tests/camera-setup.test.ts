import assert from "node:assert/strict";
import test from "node:test";
import { ERRORS_EN } from "../src/i18n/messages/errors";
import { copyName } from "../src/lib/copy-name";
import { decryptSecret, encryptSecret } from "../src/lib/camera-secret";
import { cameraGroupSchema, cameraSchema, parse } from "../src/lib/forms";
import { sameRtspHost, splitRtspUrl } from "../src/lib/rtsp-url";

const form = (extra: Record<string, string>) => parse(cameraSchema, { name: "C", crowdThreshold: "5", linePosition: "", source: "RTSP", ...extra });

test("AC65: dán URL có user:pass@ thì tách ra, địa chỉ không còn bí mật", () => {
  const camera = form({ rtspUrl: " rtsp://admin:p%40ss@10.0.0.5:8554/cam/live?channel=1 " });
  assert.equal(camera.rtspUrl, "rtsp://10.0.0.5:8554/cam/live?channel=1");
  assert.equal(camera.rtspUser, "admin");
  assert.equal(camera.rtspPassword, "p@ss");
  // dấu @ chưa mã hoá trong mật khẩu
  assert.deepEqual(splitRtspUrl("rtsps://u:a@b@host/x"), { url: "rtsps://host/x", user: "u", password: "a@b" });
  // ô riêng dùng khi URL không kèm
  const separate = form({ rtspUrl: "rtsp://host/x", rtspUser: "u", rtspPassword: " có cách " });
  assert.equal(separate.rtspPassword, " có cách ");
});

test("AC65: chỉ nhận rtsp/rtsps", () => {
  for (const url of ["http://host/x", "file:///etc/passwd", "rtsp:host", "rtsp://", "rtsp://u:p@", "host/x"])
    assert.throws(() => form({ rtspUrl: url }), /RTSP/, url);
  assert.throws(() => form({ rtspUrl: "" }), /Thiếu địa chỉ/);
});

test("AC66: mật khẩu lọt vào đường dẫn thì từ chối, lỗi không chứa mật khẩu", () => {
  for (const url of [
    "rtsp://admin:12/34secret@host/x", "rtsp://admin:12?secret@host", "rtsp://admin:12#secret@host",
    "rtsp://host/user=admin&password=secret&channel=1", "rtsp://host/x?pwd=secret", "rtsp://admin:se#cret@host",
  ]) {
    assert.throws(() => form({ rtspUrl: url }), (error: Error) => !error.message.includes("secret") && ERRORS_EN[error.message] !== undefined, url);
  }
  // password= để trống thì không có gì để lộ
  assert.equal(typeof splitRtspUrl("rtsp://host/user=admin&password=&channel=1"), "object");
});

test("đổi về Webcam thì bỏ thông tin kết nối", () => {
  const camera = form({ source: "BROWSER", rtspUrl: "rtsp://u:p@host", rtspUser: "u", rtspPassword: "p" });
  assert.deepEqual([camera.rtspUrl, camera.rtspUser, camera.rtspPassword, camera.clearPassword], [null, null, null, true]);
});

test("đổi giao thức, máy hoặc cổng thì không dùng lại mật khẩu", () => {
  assert.equal(sameRtspHost("rtsp://Cam/x", "rtsp://cam:554/y"), true);
  assert.equal(sameRtspHost("rtsp://cam/x", "rtsp://other/x"), false);
  assert.equal(sameRtspHost("rtsp://cam/x", "rtsp://cam:8554/x"), false);
  assert.equal(sameRtspHost("rtsps://cam/x", "rtsp://cam/x"), false);
  assert.equal(sameRtspHost(null, "rtsp://cam"), false);
});

test("AC66: mật khẩu được mã hoá và giải mã lại được", () => {
  process.env.CAMERA_SECRET = "khoa-thu-nghiem-0123456789";
  const stored = encryptSecret("mật khẩu");
  assert.ok(!stored.includes("mật khẩu"));
  assert.equal(decryptSecret(stored), "mật khẩu");
});

test("AC64: kiểm tra form nhóm", () => {
  assert.deepEqual(parse(cameraGroupSchema, { id: "", name: " Sảnh " }), { id: null, name: "Sảnh", cameraIds: [] });
  assert.throws(() => parse(cameraGroupSchema, { name: " " }), /tên nhóm/);
});

test("AC79: ô Nhận diện được đọc từ form, bỏ tích là tắt", () => {
  assert.equal(form({ source: "BROWSER", detect: "on" }).detect, true);
  assert.equal(form({ source: "BROWSER" }).detect, false);
});

test("AC74: tên bản sao giữ hậu tố và không quá 100 ký tự, kể cả khi tên gốc dài", () => {
  const vi = (name: string) => `${name} (bản sao)`;
  assert.equal(copyName("Cổng", vi), "Cổng (bản sao)");
  for (const length of [90, 91, 99, 100]) {
    const name = "a".repeat(length);
    const copy = copyName(name, vi);
    assert.ok(copy.endsWith(" (bản sao)") && copy.length <= 100 && copy !== name, `${length}: ${copy}`);
  }
  // cắt đúng giữa emoji thì bỏ cả ký tự
  assert.equal(copyName(`${"a".repeat(89)}😀xyz`, vi), vi("a".repeat(89)));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { cosine, facePose, livenessConfig, startProgress, step, type Action, type Observation, type Point, type Progress, type Step, passiveConfig, passiveRejects, passiveScore } from "../src/lib/liveness";

type P3 = [number, number, number];
// Đầu người (cm): mắt ở z=0, mũi nhô 3.2, miệng nhô 1.2. Thứ tự YuNet: mắt phải (bên trái ảnh), mắt trái, mũi, miệng phải, miệng trái.
const HEAD: P3[] = [[-3.15, 0, 0], [3.15, 0, 0], [0, 3.8, 3.2], [-2.4, 7, 1.2], [2.4, 7, 1.2]];
const PHOTO: P3[] = HEAD.map(([x, y]) => [x, y, 0]); // cùng hình chiếu chính diện nhưng phẳng
const rad = (d: number) => (d * Math.PI) / 180;

/** Xoay quanh giữa mặt (yaw dương = quay sang trái của người đó) rồi chiếu phối cảnh, camera cách `distance` cm. */
function shot(points: P3[], { yaw = 0, pitch = 0, roll = 0, distance = 60, flipZ = 1 } = {}) {
  const [W, H, focal] = [960, 720, 800];
  return points.map((p): Point => {
    let [x, y, z] = [p[0], p[1] - 3.5, p[2] * flipZ];
    [x, z] = [x * Math.cos(rad(yaw)) + z * Math.sin(rad(yaw)), -x * Math.sin(rad(yaw)) + z * Math.cos(rad(yaw))];
    [y, z] = [y * Math.cos(rad(pitch)) - z * Math.sin(rad(pitch)), y * Math.sin(rad(pitch)) + z * Math.cos(rad(pitch))];
    [x, y] = [x * Math.cos(rad(roll)) - y * Math.sin(rad(roll)), x * Math.sin(rad(roll)) + y * Math.cos(rad(roll))];
    const scale = focal / (distance - z);
    return [(W / 2 + x * scale) / W, (H / 2 + y * scale) / H];
  });
}
const pose = (points: P3[], view = {}) => facePose(shot(points, view), 960, 720)!;
const config = livenessConfig({});
const seen = (points: P3[], view = {}, similarity = 0.8): Observation => ({ faces: 1, pose: pose(points, view), similarity });

function run(action: Action, frames: Observation[], start = pose(HEAD)): Step {
  let progress: Progress = startProgress(action, start);
  let last: Step = { kind: "continue", progress };
  for (const frame of frames) {
    last = step(progress, frame, config);
    if (last.kind !== "continue") return last;
    progress = last.progress;
  }
  return last;
}

test("người thật quay đúng hướng thì đạt, cả hai hướng và khi hơi nghiêng đầu", () => {
  for (const roll of [-15, 0, 15]) {
    assert.equal(run("LEFT", [10, 22, 28].map((yaw) => seen(HEAD, { yaw, roll }))).kind, "pass");
    assert.equal(run("RIGHT", [10, 22, 28].map((yaw) => seen(HEAD, { yaw: -yaw, roll }))).kind, "pass");
  }
});

test("quay sai hướng thì trượt", () => {
  assert.deepEqual(run("LEFT", [seen(HEAD, { yaw: -28 }), seen(HEAD, { yaw: -28 })]), { kind: "fail", reason: "LIVENESS_FAILED" });
  assert.equal(run("RIGHT", [seen(HEAD, { yaw: 28 }), seen(HEAD, { yaw: 28 })]).kind, "fail");
});

test("một khung lệch đơn lẻ (nhiễu điểm mốc) chưa đủ", () => {
  assert.equal(run("LEFT", [seen(HEAD, { yaw: 30 }), seen(HEAD), seen(HEAD, { yaw: 30 }), seen(HEAD)]).kind, "continue");
});

test("ảnh phẳng xoay, lật, nghiêng ở mọi góc không qua được thử thách", () => {
  const start = pose(PHOTO, {});
  for (const distance of [35, 60, 100])
    for (let yaw = -60; yaw <= 60; yaw += 10)
      for (let pitch = -40; pitch <= 40; pitch += 20)
        for (let roll = -45; roll <= 45; roll += 15) {
          const frame = seen(PHOTO, { yaw, pitch, roll, distance });
          for (const action of ["LEFT", "RIGHT"] as const) {
            const result = run(action, [frame, frame, frame], start);
            assert.equal(result.kind, "continue", `ảnh qua được: ${JSON.stringify({ action, yaw, pitch, roll, distance })}`);
          }
        }
});

test("ảnh phẳng bị co giãn, xô lệch (affine) không đổi yaw", () => {
  const base = shot(HEAD);
  const before = facePose(base, 960, 720)!.yaw;
  for (const [a, b, c, d] of [[0.5, 0, 0, 1], [1, 0.4, 0, 1], [1, 0, 0.5, 0.7], [0.8, -0.3, 0.3, 1.2]]) {
    const warped = base.map(([x, y]): Point => [a * x + b * y, c * x + d * y]);
    assert.ok(Math.abs(facePose(warped, 960, 720)!.yaw - before) < 1e-9);
  }
});

test("đổi người, hai khuôn mặt, quá số khung thì trượt", () => {
  assert.equal(run("LEFT", [seen(HEAD, { yaw: 28 }, 0.1)]).kind, "fail");
  assert.deepEqual(run("LEFT", [{ faces: 2, pose: pose(HEAD), similarity: 0.9 }]), { kind: "fail", reason: "MULTIPLE_FACES" });
  assert.equal(run("LEFT", Array(config.maxFrames + 1).fill(seen(HEAD))).kind, "fail");
});

test("mất mặt một khung thì làm lại chuỗi khung đạt, không trượt", () => {
  const turned = seen(HEAD, { yaw: 28 });
  assert.equal(run("LEFT", [turned, { faces: 0, pose: null, similarity: 0 }, turned]).kind, "continue");
});

test("camera soi gương thì đảo chiều bằng KIOSK_YAW_MIRRORED", () => {
  const mirrored = livenessConfig({ KIOSK_YAW_MIRRORED: "true", KIOSK_TURN_FRAMES: "1" });
  const progress = startProgress("RIGHT", pose(HEAD));
  assert.equal(step(progress, seen(HEAD, { yaw: 28 }), mirrored).kind, "pass");
});

test("ngưỡng chỉnh được bằng env, giá trị hỏng thì dùng mặc định", () => {
  assert.equal(livenessConfig({ KIOSK_TURN_MIN: "0.08" }).turnMin, 0.08);
  assert.equal(livenessConfig({ KIOSK_TURN_MIN: "0" }).turnMin, 0.12);
  assert.equal(livenessConfig({ KIOSK_SAME_PERSON_MIN: "abc" }).samePersonMin, 0.35);
});

test("điểm mốc suy biến thì không đo; cosine khác số chiều là 0", () => {
  assert.equal(facePose(Array(5).fill([0.5, 0.5]), 960, 720), null);
  assert.equal(cosine([1, 0], [1, 0, 0]), 0);
  assert.equal(cosine([1, 2], [1, 2]).toFixed(6), "1.000000");
});

test("chống giả mạo thụ động: mặc định monitor không chặn, gõ sai chế độ thì chặt, ngưỡng ngoài khoảng dùng mặc định", () => {
  assert.deepEqual(passiveConfig({}), { mode: "monitor", min: 0.5 });
  assert.equal(passiveConfig({ KIOSK_PASSIVE_MODE: " OFF " }).mode, "off");
  assert.equal(passiveConfig({ KIOSK_PASSIVE_MODE: "enforced" }).mode, "enforce");
  assert.equal(passiveConfig({ KIOSK_PASSIVE_MIN: "0.8" }).min, 0.8);
  for (const bad of ["0", "2", "abc", "-1"]) assert.equal(passiveConfig({ KIOSK_PASSIVE_MIN: bad }).min, 0.5);
});

test("điểm của một lượt là trung vị phía thấp; chỉ enforce từ chối, thiếu điểm cũng từ chối", () => {
  assert.equal(passiveScore([]), null);
  assert.equal(passiveScore([0.9, 0.1, 0.8]), 0.8);
  assert.equal(passiveScore([0.9, 0.2]), 0.2);
  const enforce = passiveConfig({ KIOSK_PASSIVE_MODE: "enforce" });
  assert.equal(passiveRejects(enforce, 0.49), true);
  assert.equal(passiveRejects(enforce, 0.5), false);
  assert.equal(passiveRejects(enforce, null), true);
  assert.equal(passiveRejects(passiveConfig({}), 0), false);
  assert.equal(passiveRejects(passiveConfig({ KIOSK_PASSIVE_MODE: "off" }), null), false);
});

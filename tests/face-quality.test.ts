import assert from "node:assert/strict";
import test from "node:test";
import { enrollMin, headPose, laplacianVariance, matchPose, nextPose, pickFrames, qualityIssue, strangerAt, type HeadPose, type Shot } from "../src/lib/face-quality";
import type { Point } from "../src/lib/liveness";

const good = { faces: 1, facePx: 200, brightness: 120, sharpness: 200 };

test("AC57: lý do loại khung", () => {
  assert.equal(qualityIssue(good), null);
  assert.equal(qualityIssue({ ...good, faces: 0 }), "noFace");
  assert.equal(qualityIssue({ ...good, faces: 2 }), "manyFaces");
  assert.equal(qualityIssue({ ...good, facePx: 50 }), "small");
  assert.equal(qualityIssue({ ...good, brightness: 20 }), "dark");
  assert.equal(qualityIssue({ ...good, brightness: 240 }), "bright");
  assert.equal(qualityIssue({ ...good, sharpness: 3 }), "blurry");
});

test("độ nét: ảnh phẳng bằng 0, ảnh ô bàn cờ rất lớn", () => {
  const flat = Array(64).fill(128);
  const board = Array.from({ length: 64 }, (_, i) => ((i + Math.floor(i / 8)) % 2 ? 255 : 0));
  assert.equal(laplacianVariance(flat, 8, 8), 0);
  assert.ok(laplacianVariance(board, 8, 8) > 10_000);
});

test("tư thế: mũi lệch bên trái của người đó thì yaw dương, mũi cao lên thì pitch nhỏ đi", () => {
  // Mắt phải của người nằm bên trái ảnh. Ảnh vuông 1000 px.
  const face = (x: number, y: number): Point[] => [[0.4, 0.4], [0.6, 0.4], [x, y], [0.42, 0.65], [0.58, 0.65]];
  const front = headPose(face(0.5, 0.53), 1000, 1000)!;
  assert.ok(Math.abs(front.yaw) < 0.01 && Math.abs(front.pitch - 0.52) < 0.01);
  assert.ok(headPose(face(0.54, 0.53), 1000, 1000)!.yaw > 0.1);
  assert.ok(headPose(face(0.5, 0.49), 1000, 1000)!.pitch < front.pitch - 0.1);
  assert.equal(headPose([], 1000, 1000), null);
});

const at = (yaw: number, pitch = 0.5): HeadPose => ({ yaw, pitch });
function run(frames: HeadPose[]) {
  const shots: Shot[] = [];
  for (const frame of frames) {
    const pose = matchPose(frame, shots, nextPose(shots));
    if (pose) shots.push({ ...frame, pose });
  }
  return shots.map((s) => s.pose);
}

test("AC55: lần lượt đủ năm tư thế; phải nhìn thẳng trước", () => {
  assert.deepEqual(run([at(0.4), at(0), at(0.02), at(0.2), at(-0.2), at(0, 0.42), at(0, 0.6)]), ["FRONT", "LEFT", "RIGHT", "UP", "DOWN"]);
  assert.equal(nextPose([]), "FRONT");
});

test("camera soi gương: bên đầu tiên quyết định chiều, bên còn lại phải ngược dấu", () => {
  assert.deepEqual(run([at(0), at(-0.2), at(-0.25), at(0.2)]), ["FRONT", "LEFT", "RIGHT"]);
});

test("AC56: chọn khung từ video theo tư thế, bù đủ số lượng", () => {
  const frames = [at(0.01), at(0.02), at(0.25), at(0.01), at(-0.2), at(0, 0.4), at(0, 0.62), at(0), at(0), at(0)];
  const picked = pickFrames(frames, 6);
  assert.deepEqual(picked.poses, ["FRONT", "LEFT", "RIGHT", "UP", "DOWN"]);
  assert.equal(picked.indexes.length, 6);
  assert.ok([2, 4, 5, 6].every((i) => picked.indexes.includes(i)));
  const still = pickFrames(Array(20).fill(at(0)), 5);
  assert.deepEqual([still.poses, still.indexes.length], [["FRONT"], 5]);
  assert.equal(pickFrames([at(0)], 5).indexes.length, 1);
  assert.deepEqual(pickFrames([], 5), { indexes: [], poses: [] });
});

test("AC58: cùng một người so với ảnh ở giữa; ảnh người khác lẫn vào thì chỉ ra ảnh đó", () => {
  const front = [1, 0, 0], left = [0.6, 0.8, 0], right = [0.6, -0.8, 0], stranger = [0, 0, 1];
  assert.equal(strangerAt([left, front, right], 0.363), -1); // trái và phải chỉ cần giống ảnh ở giữa
  assert.equal(strangerAt([front, left, right, stranger], 0.363), 3);
  assert.equal(strangerAt([front, stranger], 0.363), 1);
  assert.equal(strangerAt([stranger], 0.363, [front, left]), 0);
  assert.equal(strangerAt([left], 0.363, [front, right]), -1);
});

test("khung quay quá nghiêng không được lấy", () => {
  assert.deepEqual(run([at(0), at(0.8), at(0.2)]), ["FRONT", "LEFT"]);
  assert.deepEqual(pickFrames([at(0), at(0.8), at(0.2), at(0.3)], 4).indexes, [0, 2, 3]);
});

test("AC58: ENROLL_MIN_PHOTOS mặc định 5, giá trị lạ bỏ qua", () => {
  assert.equal(enrollMin({}), 5);
  assert.equal(enrollMin({ ENROLL_MIN_PHOTOS: "3" }), 3);
  for (const bad of ["0", "16", "x", "2.5"]) assert.equal(enrollMin({ ENROLL_MIN_PHOTOS: bad }), 5);
});

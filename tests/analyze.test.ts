import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import type { AiAnalyze } from "../src/lib/ai";
import { analyzeFrame, type AnalyzeDeps } from "../src/lib/analyze";
import { facesFromPhotos } from "../src/lib/enroll";
import { MAX_SNAPSHOT_BYTES, readImage, thumbnail } from "../src/lib/images";

const face = { box: [0.1, 0.1, 0.2, 0.2] as [number, number, number, number], score: 0.9, embedding: [1, 0], modelId: "m", landmarks: [] as [number, number][] };
const ai: AiAnalyze = {
  width: 640,
  height: 480,
  faces: [face],
  plates: [{ box: face.box, text: "51G12345", score: 0.9, ocrScore: 0.8 }],
  persons: { count: 3, boxes: [{ box: face.box, score: 0.9, trackId: 1 }], in: 1, out: 0 },
  unavailable: [],
  tookMs: 1,
};

function fakes(similarity: number) {
  const recorded: { type: string; decision: string; personId?: string | null }[] = [];
  const deps: AnalyzeDeps = {
    infer: async () => ai,
    nearestFace: async () => ({ personId: "p1", similarity }),
    findPerson: async () => ({ name: "An", code: "A1", active: true, validFrom: null, validUntil: null, accessStart: null, accessEnd: null }),
    findVehicle: async () => null,
    recordDetection: async (d) => (recorded.push(d), true),
    recordLine: async () => void recorded.push({ type: "LINE", decision: "INFO" }),
    sampleCrowd: async () => {},
    addPeople: async (_id, n) => void recorded.push({ type: "PEOPLE", decision: String(n) }),
    thumbnail: async () => null,
    now: () => new Date(),
  };
  return { recorded, deps };
}

const input = { image: Buffer.alloc(0), streamId: "s", camera: { id: "c", crowdThreshold: 3, linePosition: 0.5 } };

test("khung hình: người quen, biển lạ, đông người, qua vạch; không lộ embedding", async () => {
  const { recorded, deps } = fakes(0.8);
  const result = await analyzeFrame({ ...input, features: ["face", "plate", "crowd"] }, deps);
  assert.equal(result.faces[0].decision, "GRANTED");
  assert.equal(result.faces[0].name, "An");
  assert.equal(result.plates[0].decision, "UNKNOWN");
  assert.equal(result.crowd?.alert, true);
  assert.deepEqual(recorded.map((r) => r.type), ["FACE", "PLATE", "CROWD", "LINE"]);
  assert.equal(result.newEvents, 4);
  assert.ok(!JSON.stringify(result).includes("embedding"));
});

test("dưới ngưỡng là người lạ; chức năng không yêu cầu thì bỏ", async () => {
  const { recorded, deps } = fakes(0.1);
  const result = await analyzeFrame({ ...input, features: ["face"] }, deps);
  assert.equal(result.faces[0].decision, "UNKNOWN");
  assert.equal(result.faces[0].name, null);
  assert.equal(result.plates.length, 0);
  assert.equal(result.crowd, null);
  assert.equal(recorded[0].personId, null);
});

const jpeg = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#888888", noise: { type: "gaussian", mean: 128, sigma: 50 } } }).jpeg().toBuffer();
const file = (bytes: Buffer) => new File([new Uint8Array(bytes)], "a.jpg");

test("đăng ký mặt: đúng 1 khuôn mặt, đủ lớn, đủ nét, cùng một người", async () => {
  const photo = file(await jpeg(256, 256));
  const found = { ...face, box: [0.1, 0.1, 0.8, 0.8] as [number, number, number, number], landmarks: [] };
  const infer = (...faces: (typeof found)[]) => async () => ({ ...ai, faces });
  assert.equal((await facesFromPhotos([photo], infer(found))).length, 1);
  await assert.rejects(facesFromPhotos([photo], infer()), /không thấy/);
  await assert.rejects(facesFromPhotos([photo], infer(found, found)), /nhiều hơn một/);
  await assert.rejects(facesFromPhotos([photo], infer({ ...found, box: [0.1, 0.1, 0.2, 0.2] })), /quá nhỏ/);
  const flat = file(await sharp({ create: { width: 256, height: 256, channels: 3, background: "#888888" } }).jpeg().toBuffer());
  await assert.rejects(facesFromPhotos([flat], infer(found)), /mờ/);

  // Ảnh thứ hai là người khác (embedding vuông góc), hoặc khác hẳn mẫu đã lưu.
  const other = found.embedding.map((_, i) => (i ? 0 : 1));
  const mine = found.embedding.map((_, i) => (i ? 1 : 0));
  let n = 0;
  const mixed = async () => ({ ...ai, faces: [{ ...found, embedding: n++ === 2 ? other : mine }] });
  await assert.rejects(facesFromPhotos([photo, photo, photo], mixed), /không cùng một người/);
  await assert.rejects(facesFromPhotos([photo], infer({ ...found, embedding: other }), [mine]), /không cùng một người/);
});

test("ảnh: thu nhỏ, từ chối file lạ, thumbnail <= 40KB", async () => {
  const big = await jpeg(2000, 1500);
  const read = await readImage(file(big), 960);
  assert.equal((await sharp(read).metadata()).width, 960);
  assert.ok((await thumbnail(read))!.length <= MAX_SNAPSHOT_BYTES);
  assert.ok((await thumbnail(read, [0.9, 0.9, 0.3, 0.3]))!.length <= MAX_SNAPSHOT_BYTES);
  await assert.rejects(readImage(file(Buffer.from("<svg/>"))), /JPEG/);
});

test("lượt người mới của webcam được cộng; ảnh tải lên và camera RTSP thì không", async () => {
  const withNew = { ...ai, persons: { ...ai.persons!, in: 0, newPeople: 2 } };
  const run = async (extra: { source?: "UPLOAD" }, source: "BROWSER" | "RTSP" = "BROWSER") => {
    const { recorded, deps } = fakes(0.8);
    await analyzeFrame({ ...input, camera: { ...input.camera, source }, features: ["crowd"], ...extra }, { ...deps, infer: async () => withNew });
    return recorded.filter((r) => r.type === "PEOPLE").map((r) => r.decision);
  };
  assert.deepEqual(await run({}), ["2"]);
  assert.deepEqual(await run({ source: "UPLOAD" }), []);
  assert.deepEqual(await run({}, "RTSP"), []);
});

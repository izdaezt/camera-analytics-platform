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

test("đăng ký mặt: đúng 1 khuôn mặt", async () => {
  const photo = file(await jpeg(64, 64));
  const infer = (count: number) => async () => ({ ...ai, faces: Array(count).fill(face) });
  assert.equal((await facesFromPhotos([photo], infer(1))).length, 1);
  await assert.rejects(facesFromPhotos([photo], infer(0)), /không thấy/);
  await assert.rejects(facesFromPhotos([photo], infer(2)), /nhiều hơn một/);
});

test("ảnh: thu nhỏ, từ chối file lạ, thumbnail <= 40KB", async () => {
  const big = await jpeg(2000, 1500);
  const read = await readImage(file(big), 960);
  assert.equal((await sharp(read).metadata()).width, 960);
  assert.ok((await thumbnail(read))!.length <= MAX_SNAPSHOT_BYTES);
  assert.ok((await thumbnail(read, [0.9, 0.9, 0.3, 0.3]))!.length <= MAX_SNAPSHOT_BYTES);
  await assert.rejects(readImage(file(Buffer.from("<svg/>"))), /JPEG/);
});

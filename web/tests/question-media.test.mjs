import test from "node:test";
import assert from "node:assert/strict";
import { isQuestionMediaKey, mediaKeysOf, sniffQuestionImage, examQuestionMediaUrl } from "../src/lib/question-media.ts";

const A = "0193b6d2-1c2e-7a00-8000-000000000001";
const B = "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f";

test("kunci gambar soal hanya menerima folder question-media/<uuid>/<uuid>.<png|jpg|webp>", () => {
  assert.equal(isQuestionMediaKey(`question-media/${A}/${B}.png`), true);
  assert.equal(isQuestionMediaKey(`question-media/${A}/${B}.webp`), true);
  assert.equal(isQuestionMediaKey(`question-media/${A}/${B}.gif`), false);
  assert.equal(isQuestionMediaKey(`registration-evidence/${A}/${B}.png`), false);
  assert.equal(isQuestionMediaKey(`question-media/../${A}/${B}.png`), false);
  assert.equal(isQuestionMediaKey(`question-media/${A}/${B}.png?x`), false);
  assert.equal(isQuestionMediaKey(null), false);
});

test("mediaKeysOf membuang nilai JSON yang rusak", () => {
  assert.deepEqual(mediaKeysOf(null), []);
  assert.deepEqual(mediaKeysOf({ a: 1 }), []);
  assert.deepEqual(mediaKeysOf([`question-media/${A}/${B}.jpg`, "x", 3]), [`question-media/${A}/${B}.jpg`]);
});

test("magic bytes PNG/JPG/WebP dikenali, lainnya ditolak", () => {
  assert.equal(sniffQuestionImage(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]))?.ext, "png");
  assert.equal(sniffQuestionImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext, "jpg");
  const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);
  assert.equal(sniffQuestionImage(webp)?.contentType, "image/webp");
  assert.equal(sniffQuestionImage(new Uint8Array([...Buffer.from("GIF89a")])), null);
  assert.equal(sniffQuestionImage(new Uint8Array([...Buffer.from("<svg>")])), null);
});

test("URL gambar peserta terikat ke sesi dan kunci di-encode", () => {
  assert.equal(examQuestionMediaUrl("s1", `question-media/${A}/${B}.png`), `/api/exam/sessions/s1/media?key=question-media%2F${A}%2F${B}.png`);
});

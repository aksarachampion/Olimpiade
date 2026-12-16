import test from "node:test";
import assert from "node:assert/strict";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { ImageFormatError, sniffImageKind, toPdfImage } from "../src/server/lib/pdf-image.ts";
import { certificateLayoutSchema, defaultCertificateLayout, normalizeCertificateLayout } from "../src/lib/certificate-layout.ts";

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** PNG kecil: `pixel(x, y)` mengembalikan array byte per piksel; semua baris filter 0. */
function png(width, height, colorType, channels, pixel, { depth = 8, interlace = 0 } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = colorType;
  ihdr[12] = interlace;
  const rows = [];
  for (let y = 0; y < height; y++) {
    rows.push(0);
    for (let x = 0; x < width; x++) rows.push(...pixel(x, y).slice(0, channels));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.from(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("magic bytes: PNG dan JPEG dikenali, lainnya ditolak", () => {
  assert.equal(sniffImageKind(png(2, 2, 2, 3, () => [1, 2, 3])), "png");
  assert.equal(sniffImageKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), "jpeg");
  assert.equal(sniffImageKind(Buffer.from("%PDF-1.4")), null);
  assert.equal(sniffImageKind(Buffer.from("GIF89a")), null);
  assert.throws(() => toPdfImage(Buffer.from("<svg></svg>")), ImageFormatError);
});

test("PNG RGB tanpa alfa: data IDAT dipakai langsung dengan predictor", () => {
  const bytes = png(3, 2, 2, 3, () => [10, 20, 30]);
  const img = toPdfImage(bytes);
  assert.equal(img.width, 3);
  assert.equal(img.height, 2);
  assert.equal(img.colorSpace, "/DeviceRGB");
  assert.equal(img.filter, "/FlateDecode");
  assert.match(img.decodeParms, /Predictor 15 \/Colors 3/);
});

test("PNG RGBA diratakan di atas putih", () => {
  // Piksel transparan penuh → putih; piksel opak → warna asli.
  const img = toPdfImage(png(2, 1, 6, 4, (x) => (x === 0 ? [0, 0, 0, 0] : [200, 100, 50, 255])));
  assert.equal(img.decodeParms, undefined);
  assert.deepEqual([...inflateSync(img.data)], [255, 255, 255, 200, 100, 50]);
});

test("PNG 16-bit dan interlaced ditolak dengan pesan jelas", () => {
  assert.throws(() => toPdfImage(png(1, 1, 2, 3, () => [0, 0, 0], { depth: 16 })), /8-bit/);
  assert.throws(() => toPdfImage(png(1, 1, 2, 3, () => [0, 0, 0], { interlace: 1 })), /interlace/);
});

test("JPEG: ukuran dibaca dari SOF0, CMYK ditolak", () => {
  const sof = (components) =>
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x52, 0x03, 0x4a, components, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const img = toPdfImage(sof(3));
  assert.equal(img.width, 842);
  assert.equal(img.height, 594);
  assert.equal(img.filter, "/DCTDecode");
  assert.throws(() => toPdfImage(sof(4)), /CMYK/);
});

test("layout bawaan valid dan layout lama/parsial tetap terbaca", () => {
  assert.equal(certificateLayoutSchema.safeParse(defaultCertificateLayout()).success, true);
  // Bentuk dari seed lama: { name: { x, y }, qr: { x, y } }.
  const legacy = normalizeCertificateLayout({ name: { x: 0.5, y: 0.45 }, qr: { x: 0.85, y: 0.8 } });
  assert.equal(legacy.fields.name.y, 0.45);
  assert.equal(legacy.fields.name.size, defaultCertificateLayout().fields.name.size);
  assert.equal(certificateLayoutSchema.safeParse(legacy).success, true);
  // Nilai rusak diabaikan per kolom, bukan membuat unduhan gagal.
  const broken = normalizeCertificateLayout({ orientation: "portrait", fields: { name: { x: 7, color: "red" }, date: { size: 20 } } });
  assert.equal(broken.orientation, "portrait");
  assert.deepEqual(broken.fields.name, defaultCertificateLayout("portrait").fields.name);
  assert.equal(broken.fields.date.size, 20);
  assert.deepEqual(normalizeCertificateLayout(null), defaultCertificateLayout());
});

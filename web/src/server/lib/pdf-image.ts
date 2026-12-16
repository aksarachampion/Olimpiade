import { deflateSync, inflateSync } from "node:zlib";

/**
 * Ubah file PNG/JPEG menjadi objek gambar PDF (XObject) tanpa dependensi tambahan.
 * JPEG disematkan apa adanya (DCTDecode). PNG tanpa alfa memakai data IDAT langsung
 * (FlateDecode + predictor PNG); PNG beralfa diratakan di atas latar putih.
 * Tidak memakai "server-only" agar bisa diuji dengan node --test.
 */

export type PdfImage = {
  width: number;
  height: number;
  /** Nilai /ColorSpace PDF, mis. "/DeviceRGB" atau "[/Indexed /DeviceRGB 255 <...>]". */
  colorSpace: string;
  bitsPerComponent: number;
  filter: "/DCTDecode" | "/FlateDecode";
  decodeParms?: string;
  data: Buffer;
};

export type ImageKind = "png" | "jpeg";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Deteksi jenis dari magic bytes (bukan dari nama/tipe file kiriman browser). */
export function sniffImageKind(bytes: Uint8Array): ImageKind | null {
  if (bytes.length >= 8 && PNG_SIG.every((v, i) => bytes[i] === v)) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  return null;
}

export class ImageFormatError extends Error {}

function parseJpeg(buf: Buffer): PdfImage {
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) throw new ImageFormatError("Struktur JPEG tidak valid.");
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    // SOF0 (baseline), SOF1 (extended), SOF2 (progresif) didukung pembaca PDF.
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (i + 9 >= buf.length) break;
      const bits = buf[i + 4];
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      const components = buf[i + 9];
      if (bits !== 8) throw new ImageFormatError("JPEG harus 8-bit.");
      if (components !== 1 && components !== 3) throw new ImageFormatError("JPEG harus RGB atau grayscale (bukan CMYK).");
      if (!width || !height) throw new ImageFormatError("Ukuran JPEG tidak valid.");
      return { width, height, colorSpace: components === 3 ? "/DeviceRGB" : "/DeviceGray", bitsPerComponent: 8, filter: "/DCTDecode", data: buf };
    }
    if (marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      throw new ImageFormatError("Jenis kompresi JPEG ini tidak didukung. Simpan ulang sebagai JPEG standar.");
    }
    if (marker === 0xda) break;
    i += 2 + len;
  }
  throw new ImageFormatError("Ukuran JPEG tidak ditemukan.");
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Balikkan filter baris PNG (8-bit, `bpp` byte per piksel). */
function unfilter(raw: Buffer, width: number, height: number, bpp: number) {
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new ImageFormatError("Data PNG terpotong.");
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const type = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x];
      const a = x >= bpp ? out[row + x - bpp] : 0;
      const b = y > 0 ? out[prev + x] : 0;
      const c = x >= bpp && y > 0 ? out[prev + x - bpp] : 0;
      let r: number;
      switch (type) {
        case 0: r = v; break;
        case 1: r = v + a; break;
        case 2: r = v + b; break;
        case 3: r = v + ((a + b) >> 1); break;
        case 4: r = v + paeth(a, b, c); break;
        default: throw new ImageFormatError("Filter PNG tidak dikenal.");
      }
      out[row + x] = r & 0xff;
    }
  }
  return out;
}

function parsePng(buf: Buffer): PdfImage {
  let i = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = -1;
  let interlace = 0;
  let palette: Buffer | null = null;
  const idat: Buffer[] = [];
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    const data = buf.subarray(i + 8, i + 8 + len);
    if (data.length !== len) throw new ImageFormatError("Data PNG terpotong.");
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "PLTE") palette = Buffer.from(data);
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    i += 12 + len;
  }
  if (!width || !height || !idat.length) throw new ImageFormatError("PNG tidak valid.");
  if (interlace) throw new ImageFormatError("PNG interlaced tidak didukung. Simpan ulang tanpa interlace.");
  const compressed = Buffer.concat(idat);

  if (colorType === 3) {
    if (!palette || ![1, 2, 4, 8].includes(depth)) throw new ImageFormatError("PNG palet tidak valid.");
    const colors = palette.length / 3;
    return {
      width,
      height,
      colorSpace: `[/Indexed /DeviceRGB ${colors - 1} <${palette.toString("hex")}>]`,
      bitsPerComponent: depth,
      filter: "/FlateDecode",
      decodeParms: `<< /Predictor 15 /Colors 1 /BitsPerComponent ${depth} /Columns ${width} >>`,
      data: compressed,
    };
  }
  if (depth !== 8) throw new ImageFormatError("PNG harus 8-bit per kanal. Simpan ulang sebagai PNG 8-bit (24/32-bit).");
  if (colorType === 0 || colorType === 2) {
    const colors = colorType === 2 ? 3 : 1;
    return {
      width,
      height,
      colorSpace: colors === 3 ? "/DeviceRGB" : "/DeviceGray",
      bitsPerComponent: 8,
      filter: "/FlateDecode",
      decodeParms: `<< /Predictor 15 /Colors ${colors} /BitsPerComponent 8 /Columns ${width} >>`,
      data: compressed,
    };
  }
  if (colorType === 4 || colorType === 6) {
    // Ada kanal alfa: ratakan di atas putih (latar sertifikat tidak perlu transparan).
    const bpp = colorType === 6 ? 4 : 2;
    const colors = bpp - 1;
    const pixels = unfilter(inflateSync(compressed), width, height, bpp);
    const out = Buffer.alloc(width * height * colors);
    for (let p = 0, o = 0; p < pixels.length; p += bpp) {
      const alpha = pixels[p + bpp - 1];
      for (let c = 0; c < colors; c++) out[o++] = Math.round((pixels[p + c] * alpha + 255 * (255 - alpha)) / 255);
    }
    return { width, height, colorSpace: colors === 3 ? "/DeviceRGB" : "/DeviceGray", bitsPerComponent: 8, filter: "/FlateDecode", data: deflateSync(out) };
  }
  throw new ImageFormatError("Jenis warna PNG tidak didukung.");
}

/** Parse gambar; melempar ImageFormatError dengan pesan yang aman ditampilkan. */
export function toPdfImage(bytes: Buffer): PdfImage {
  const kind = sniffImageKind(bytes);
  if (kind === "png") return parsePng(bytes);
  if (kind === "jpeg") return parseJpeg(bytes);
  throw new ImageFormatError("File harus gambar PNG atau JPG.");
}

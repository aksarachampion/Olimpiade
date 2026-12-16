import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { del as blobDel, get as blobGet, head as blobHead, put as blobPut } from "@vercel/blob";

/**
 * Pembungkus Vercel Blob. Di produksi (atau bila BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID ada) semua
 * panggilan diteruskan ke Vercel Blob apa adanya. Saat development tanpa token, file
 * disimpan di folder `.local-blob/` agar alur unggah bukti bisa dites di laptop.
 */
const useLocal = () => !process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID && process.env.NODE_ENV !== "production";
const ROOT = path.join(process.cwd(), ".local-blob");

function localPath(pathname: string) {
  const full = path.resolve(ROOT, pathname);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Path blob tidak valid.");
  return full;
}

type Meta = { contentType: string; size: number; uploadedAt: string; etag: string };

async function readMeta(pathname: string): Promise<Meta | null> {
  try {
    return JSON.parse(await readFile(localPath(pathname) + ".meta.json", "utf8")) as Meta;
  } catch {
    return null;
  }
}

async function toBuffer(body: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Blob) return Buffer.from(await body.arrayBuffer());
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (typeof body === "string") return Buffer.from(body);
  return Buffer.from(await new Response(body as BodyInit).arrayBuffer());
}

export const put: typeof blobPut = (async (pathname, body, options) => {
  if (!useLocal()) return blobPut(pathname, body, options);
  let finalPath = pathname;
  if (options?.addRandomSuffix) {
    const ext = path.extname(pathname);
    finalPath = `${pathname.slice(0, pathname.length - ext.length)}-${randomBytes(8).toString("hex")}${ext}`;
  }
  const file = localPath(finalPath);
  const bytes = await toBuffer(body);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  const contentType = options?.contentType ?? "application/octet-stream";
  const meta: Meta = { contentType, size: bytes.byteLength, uploadedAt: new Date().toISOString(), etag: `"${randomBytes(6).toString("hex")}"` };
  await writeFile(file + ".meta.json", JSON.stringify(meta));
  const url = `local-blob://${finalPath}`;
  return { pathname: finalPath, url, downloadUrl: url, contentType, contentDisposition: "inline", etag: meta.etag };
}) as typeof blobPut;

export const head: typeof blobHead = (async (urlOrPathname, options) => {
  if (!useLocal()) return blobHead(urlOrPathname, options);
  const pathname = urlOrPathname.replace(/^local-blob:\/\//, "");
  const meta = await readMeta(pathname);
  if (!meta) throw new Error("Blob tidak ditemukan.");
  const url = `local-blob://${pathname}`;
  return { pathname, url, downloadUrl: url, contentType: meta.contentType, size: meta.size, uploadedAt: new Date(meta.uploadedAt), cacheControl: "private", contentDisposition: "inline", etag: meta.etag };
}) as typeof blobHead;

export const get: typeof blobGet = (async (urlOrPathname, options) => {
  if (!useLocal()) return blobGet(urlOrPathname, options);
  const pathname = urlOrPathname.replace(/^local-blob:\/\//, "");
  const meta = await readMeta(pathname);
  if (!meta) return null;
  const file = localPath(pathname);
  await stat(file);
  const bytes = await readFile(file);
  const url = `local-blob://${pathname}`;
  return {
    statusCode: 200,
    stream: new Response(bytes).body!,
    headers: new Headers({ "content-type": meta.contentType }),
    blob: { pathname, url, downloadUrl: url, contentType: meta.contentType, size: meta.size, uploadedAt: new Date(meta.uploadedAt), cacheControl: "private", contentDisposition: "inline", etag: meta.etag },
  };
}) as typeof blobGet;

/** Hapus blob (pathname/url). Lokal: hapus file + metadata; tidak error bila sudah tidak ada. */
export async function del(urlOrPathname: string): Promise<void> {
  if (!useLocal()) return blobDel(urlOrPathname);
  const file = localPath(urlOrPathname.replace(/^local-blob:\/\//, ""));
  await rm(file, { force: true });
  await rm(file + ".meta.json", { force: true });
}

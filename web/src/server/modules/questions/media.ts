import "server-only";
import { randomUUID } from "node:crypto";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { del, get, put } from "@/server/lib/blob";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { QUESTION_MEDIA_MAX_BYTES, isQuestionMediaKey, mediaKeysOf, sniffQuestionImage } from "@/lib/question-media";

/**
 * Gambar soal: unggah (staf), hapus berkas yatim, dan alirkan berkas ke staf/peserta.
 * Berkas disimpan privat di `question-media/<id soal atau uuid>/<uuid>.<ext>`.
 * Kunci baru menempel ke soal saat soal disimpan (questions/service.ts → saveQuestion).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function uploadQuestionMedia(actor: Actor, form: FormData | null) {
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION", "Pilih berkas gambar.");
  if (file.size < 1 || file.size > QUESTION_MEDIA_MAX_BYTES) throw new AppError("VALIDATION", "Ukuran gambar maksimal 2 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = sniffQuestionImage(bytes);
  if (!kind) throw new AppError("VALIDATION", "Format yang diizinkan: PNG, JPG, atau WebP.");

  // Folder = id soal bila sedang mengubah soal yang ada; selain itu uuid acak.
  const rawQuestionId = form?.get("questionId");
  let folder: string = randomUUID();
  if (typeof rawQuestionId === "string" && rawQuestionId) {
    if (!UUID.test(rawQuestionId)) throw notFound("Soal");
    const q = await db.question.findUnique({ where: { id: rawQuestionId }, select: { id: true } });
    if (!q) throw notFound("Soal");
    folder = q.id.toLowerCase();
  }
  const pathname = `question-media/${folder}/${randomUUID()}.${kind.ext}`;
  try {
    await put(pathname, bytes, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: kind.contentType });
  } catch (error) {
    console.error("[question-media] storage put failed", error instanceof Error ? error.message : error);
    throw new AppError("PROVIDER_ERROR", "Gambar gagal diunggah ke penyimpanan. Coba lagi beberapa saat.");
  }
  await db.$transaction((tx) =>
    writeAudit(tx, { actor, action: "QUESTION.MEDIA_UPLOAD", entityType: "questions", entityId: folder, after: { key: pathname, size: bytes.byteLength, contentType: kind.contentType } }),
  );
  return { key: pathname, contentType: kind.contentType, size: bytes.byteLength };
}

/** Apakah kunci masih dipakai soal mana pun (termasuk versi lama yang diarsipkan)? */
async function isReferenced(key: string) {
  const [stem, option] = await Promise.all([
    db.question.count({ where: { mediaFileKeys: { array_contains: [key] } } }),
    db.questionOption.count({ where: { mediaFileKey: key } }),
  ]);
  return stem + option > 0;
}

/** Hapus berkas yang tidak dipakai soal mana pun. Berkas yang masih dipakai tidak disentuh. */
export async function deleteQuestionMedia(actor: Actor, key: unknown) {
  if (!isQuestionMediaKey(key)) throw notFound("Gambar");
  if (await isReferenced(key)) throw invalidState("Gambar masih dipakai soal tersimpan. Hapus dari soal lalu simpan; berkas dibersihkan otomatis.");
  await del(key);
  await db.$transaction((tx) => writeAudit(tx, { actor, action: "QUESTION.MEDIA_DELETE", entityType: "questions", entityId: key.split("/")[1], before: { key } }));
  return { deleted: true };
}

/** Setelah soal disimpan: hapus berkas lama yang tidak lagi dipakai (best-effort, di luar transaksi). */
export async function cleanupQuestionMedia(keys: string[]) {
  for (const key of new Set(keys.filter(isQuestionMediaKey))) {
    try {
      if (!(await isReferenced(key))) await del(key);
    } catch (error) {
      console.error("[question-media] cleanup failed", key, error instanceof Error ? error.message : error);
    }
  }
}

/** Semua kunci gambar (batang + opsi) sebuah soal. */
export function questionMediaKeys(q: { mediaFileKeys: unknown; options: { mediaFileKey: string | null }[] }) {
  return [...mediaKeysOf(q.mediaFileKeys), ...q.options.map((o) => o.mediaFileKey).filter(isQuestionMediaKey)];
}

/**
 * Peserta hanya boleh melihat gambar soal dari paket sesi ujiannya sendiri yang sedang berjalan.
 * Selain itu → NOT_FOUND (tidak membocorkan apakah gambar itu ada).
 */
export async function assertParticipantMediaAccess(actor: Actor, sessionId: string, key: string) {
  if (!UUID.test(sessionId) || !isQuestionMediaKey(key)) throw notFound("Gambar");
  const s = await db.examSession.findUnique({ where: { id: sessionId }, select: { userId: true, status: true, competitionSubjectId: true } });
  if (!s || s.userId !== actor.id || s.status !== "IN_PROGRESS") throw notFound("Gambar");
  const entries = await db.competitionSubjectQuestion.findMany({
    where: { competitionSubjectId: s.competitionSubjectId },
    select: { question: { select: { mediaFileKeys: true, options: { select: { mediaFileKey: true } } } } },
  });
  if (!entries.some((e) => questionMediaKeys(e.question).includes(key))) throw notFound("Gambar");
}

/** Alirkan gambar dengan content-type tersimpan, cache privat, dan ETag. */
export async function streamQuestionMedia(request: Request, key: string) {
  if (!isQuestionMediaKey(key)) throw notFound("Gambar");
  const blob = await get(key, { access: "private", ifNoneMatch: request.headers.get("if-none-match") ?? undefined }).catch(() => null);
  if (!blob) throw notFound("Gambar");
  // Nama berkas unik (uuid) dan tidak pernah ditimpa, jadi aman di-cache browser.
  const cacheControl = "private, max-age=3600";
  if (blob.statusCode === 304) return new Response(null, { status: 304, headers: { ETag: blob.blob.etag, "Cache-Control": cacheControl } });
  const contentType = sniffContentTypeFromKey(key);
  return new Response(blob.stream, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": cacheControl,
      ETag: blob.blob.etag,
    },
  });
}

function sniffContentTypeFromKey(key: string) {
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

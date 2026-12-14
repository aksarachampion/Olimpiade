import { randomUUID } from "node:crypto";
import { put } from "@/server/lib/blob";
import { NextRequest } from "next/server";
import { getCurrentActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { isRegistrationOpen } from "@/server/modules/competitions/service";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const IMAGE_TYPES = {
  "image/jpeg": { extension: "jpg", matches: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { extension: "png", matches: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  "image/webp": { extension: "webp", matches: (b: Buffer) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" },
} as const;

export async function POST(request: NextRequest) {
  const actor = await getCurrentActor();
  if (!actor) {
    return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  }
  if (actor.role !== "PARTICIPANT") {
    return Response.json({ error: { code: "FORBIDDEN", message: "Hanya peserta yang dapat mengunggah bukti." } }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const competitionId = form?.get("competitionId");
  const freeRequirementId = form?.get("freeRequirementId");
  const file = form?.get("file");
  if (
    typeof competitionId !== "string" ||
    typeof freeRequirementId !== "string" ||
    !(file instanceof File)
  ) {
    return Response.json({ error: { code: "VALIDATION", message: "Event, syarat, dan file wajib diisi." } }, { status: 422 });
  }
  if (file.size < 1 || file.size > MAX_FILE_SIZE) {
    return Response.json({ error: { code: "VALIDATION", message: "Ukuran gambar maksimal 4 MB." } }, { status: 422 });
  }

  const requirement = await db.freeRequirement.findFirst({
    where: {
      id: freeRequirementId,
      competitionId,
      isActive: true,
      isRequired: true,
      inputType: "FILE_UPLOAD",
    },
    include: { competition: true },
  });
  // Setelah pendaftaran ditutup, peserta yang buktinya ditolak tetap boleh mengunggah pengganti.
  const canFixRejected = requirement
    ? Boolean(await db.registration.findFirst({ where: { userId: actor.id, competitionId, registrationType: "FREE", status: "REJECTED" }, select: { id: true } }))
    : false;
  if (!requirement || !requirement.competition.freeRegistrationEnabled || (!isRegistrationOpen(requirement.competition) && !canFixRejected)) {
    return Response.json({ error: { code: "INVALID_STATE", message: "Syarat upload tidak tersedia untuk event ini." } }, { status: 409 });
  }

  const imageType = IMAGE_TYPES[file.type as keyof typeof IMAGE_TYPES];
  if (!imageType) {
    return Response.json({ error: { code: "VALIDATION", message: "Format yang diizinkan: JPEG, PNG, atau WebP." } }, { status: 422 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!imageType.matches(bytes)) {
    return Response.json({ error: { code: "VALIDATION", message: "Isi file tidak cocok dengan tipe gambar." } }, { status: 422 });
  }

  const pathname = `registration-evidence/${actor.id}/${competitionId}/${freeRequirementId}/${randomUUID()}.${imageType.extension}`;
  let blob;
  try {
    blob = await put(pathname, bytes, {
      access: "private",
      addRandomSuffix: true,
      allowOverwrite: false,
      contentType: file.type,
      cacheControlMaxAge: 60,
    });
  } catch (error) {
    // Tanpa ini Next membalas 500 kosong dan peserta melihat "JSON.parse: unexpected end of data".
    console.error("[evidence-upload] storage put failed", error instanceof Error ? error.message : error);
    return Response.json({ error: { code: "UPLOAD_FAILED", message: "Bukti gagal diunggah ke penyimpanan. Coba lagi beberapa saat." } }, { status: 503 });
  }
  return Response.json({ fileKey: blob.pathname, fileName: file.name, contentType: file.type, size: bytes.byteLength }, { status: 201 });
}

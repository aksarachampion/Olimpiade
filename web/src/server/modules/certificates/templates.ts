import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { del, head, put } from "@/server/lib/blob";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { ImageFormatError, sniffImageKind, toPdfImage } from "@/server/lib/pdf-image";
import { certificateLayoutSchema, defaultCertificateLayout, normalizeCertificateLayout, SAMPLE_CERTIFICATE_DATA, type CertificateLayout } from "@/lib/certificate-layout";
import { BUILTIN_BACKGROUND_KEY, isUploadedBackground, loadBackground, renderDefaultPage, renderTemplatePage, TEMPLATE_BLOB_PREFIX } from "./render";

/**
 * Kelola template sertifikat per event + tipe (WINNER/PARTICIPATION).
 * - Hanya satu template aktif per event + tipe; penerbitan memakai template aktif itu.
 * - Tanpa template aktif, penerbitan memakai "Desain bawaan" (baris template otomatis
 *   dengan kunci latar `builtin:default`, karena sertifikat wajib menunjuk ke template).
 * - Template yang sudah dipakai sertifikat tidak bisa dihapus (cukup dinonaktifkan).
 */

export type TemplateType = "WINNER" | "PARTICIPATION";

/** Batas 4 MB: di bawah batas body permintaan Vercel (±4,5 MB). */
export const TEMPLATE_MAX_BYTES = 4 * 1024 * 1024;
const MIN_SIDE = 600;
const MAX_SIDE = 10000;

const nameSchema = z.string().trim().min(3, "Nama template minimal 3 karakter.").max(120, "Nama template maksimal 120 karakter.");
const typeSchema = z.enum(["WINNER", "PARTICIPATION"]);

export const createTemplateSchema = z.object({ competitionId: z.string().uuid(), type: typeSchema, name: nameSchema });
export const updateTemplateSchema = z.object({ name: nameSchema.optional(), layout: certificateLayoutSchema.optional() }).refine((v) => v.name !== undefined || v.layout !== undefined, "Tidak ada perubahan.");

const isBuiltin = (key: string) => key === BUILTIN_BACKGROUND_KEY;

async function backgroundStatus(key: string): Promise<"ok" | "missing" | "builtin"> {
  if (isBuiltin(key) || !isUploadedBackground(key)) return isBuiltin(key) ? "builtin" : "missing";
  try {
    await head(key);
    return "ok";
  } catch {
    return "missing";
  }
}

export async function listTemplates(competitionId: string) {
  const rows = await db.certificateTemplate.findMany({
    where: { competitionId },
    orderBy: [{ type: "asc" }, { isActive: "desc" }, { createdAt: "asc" }],
    include: { _count: { select: { certificates: true } } },
  });
  return Promise.all(
    rows.map(async (t) => ({
      id: t.id,
      competitionId: t.competitionId,
      type: t.type,
      name: t.name,
      isActive: t.isActive,
      builtin: isBuiltin(t.backgroundFileKey),
      background: await backgroundStatus(t.backgroundFileKey),
      layout: normalizeCertificateLayout(t.layout),
      certificateCount: t._count.certificates,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    })),
  );
}

async function findTemplate(id: string) {
  const t = await db.certificateTemplate.findUnique({ where: { id } });
  if (!t) throw notFound("Template sertifikat");
  return t;
}

/** Validasi + simpan gambar latar ke Blob. Mengembalikan kunci dan orientasi dari rasio gambar. */
async function storeBackground(competitionId: string, bytes: Buffer) {
  if (bytes.length < 1) throw new AppError("VALIDATION", "Pilih gambar latar sertifikat.");
  if (bytes.length > TEMPLATE_MAX_BYTES) throw new AppError("VALIDATION", "Ukuran gambar latar maksimal 4 MB.");
  const kind = sniffImageKind(bytes);
  if (!kind) throw new AppError("VALIDATION", "Gambar latar harus file PNG atau JPG yang valid.");
  let size: { width: number; height: number };
  try {
    size = toPdfImage(bytes);
  } catch (err) {
    throw new AppError("VALIDATION", err instanceof ImageFormatError ? err.message : "Gambar latar tidak bisa dibaca.");
  }
  if (Math.min(size.width, size.height) < MIN_SIDE || Math.max(size.width, size.height) > MAX_SIDE) {
    throw new AppError("VALIDATION", `Resolusi gambar ${size.width}×${size.height}. Minimal ${MIN_SIDE} px per sisi (disarankan 3508×2480 untuk A4).`);
  }
  const key = `${TEMPLATE_BLOB_PREFIX}${competitionId}/${randomUUID()}.${kind === "png" ? "png" : "jpg"}`;
  try {
    await put(key, bytes, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: kind === "png" ? "image/png" : "image/jpeg", cacheControlMaxAge: 60 });
  } catch (err) {
    console.error("[certificate-template] gagal menyimpan latar", key, err);
    const reason = err instanceof Error ? err.message : "";
    if (/token|credential/i.test(reason)) throw new AppError("PROVIDER_ERROR", "Penyimpanan file (Vercel Blob) belum tersambung ke server. Sambungkan Blob store ke project lalu redeploy.");
    if (/private/i.test(reason)) throw new AppError("PROVIDER_ERROR", "Penyimpanan file di server belum mendukung file privat. Hubungi pengelola server.");
    throw new AppError("PROVIDER_ERROR", "Gambar latar gagal disimpan. Coba lagi beberapa saat.");
  }
  return { key, width: size.width, height: size.height, orientation: (size.width >= size.height ? "landscape" : "portrait") as CertificateLayout["orientation"] };
}

/** Hapus blob latar tanpa menggagalkan permintaan (file yatim hanya memakan ruang). */
async function removeBackground(key: string) {
  if (!isUploadedBackground(key)) return;
  const stillUsed = await db.certificateTemplate.count({ where: { backgroundFileKey: key } });
  if (stillUsed) return;
  try {
    await del(key);
  } catch (err) {
    console.error("[sertifikat] latar lama gagal dihapus", key, err);
  }
}

export async function createTemplate(actor: Actor, raw: unknown, bytes: Buffer) {
  const input = createTemplateSchema.parse(raw);
  const competition = await db.competition.findUnique({ where: { id: input.competitionId }, select: { id: true } });
  if (!competition) throw notFound("Event");
  const bg = await storeBackground(competition.id, bytes);
  try {
    return await db.$transaction(async (tx) => {
      // Template pertama untuk event + jenis ini langsung aktif, agar unggahan langsung terpakai.
      const hasActive = await tx.certificateTemplate.count({ where: { competitionId: competition.id, type: input.type, isActive: true } });
      const activate = hasActive === 0;
      const row = await tx.certificateTemplate.create({
        data: {
          competitionId: competition.id,
          type: input.type,
          name: input.name,
          backgroundFileKey: bg.key,
          layout: defaultCertificateLayout(bg.orientation) as unknown as Prisma.InputJsonValue,
          isActive: activate,
        },
      });
      await writeAudit(tx, {
        actor,
        action: "CERTIFICATE_TEMPLATE.CREATE",
        entityType: "certificate_templates",
        entityId: row.id,
        after: { competitionId: row.competitionId, type: row.type, name: row.name, isActive: row.isActive, backgroundFileKey: bg.key, width: bg.width, height: bg.height, bytes: bytes.length },
      });
      return { id: row.id, activated: activate };
    });
  } catch (err) {
    await removeBackground(bg.key);
    throw err;
  }
}

export async function updateTemplate(actor: Actor, id: string, raw: unknown) {
  const input = updateTemplateSchema.parse(raw);
  const before = await findTemplate(id);
  if (input.layout && isBuiltin(before.backgroundFileKey)) throw invalidState("Desain bawaan tidak memakai tata letak. Unggah gambar latar terlebih dahulu.");
  return db.$transaction(async (tx) => {
    const row = await tx.certificateTemplate.update({
      where: { id },
      data: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.layout ? { layout: input.layout as unknown as Prisma.InputJsonValue } : {}) },
    });
    await writeAudit(tx, {
      actor,
      action: "CERTIFICATE_TEMPLATE.UPDATE",
      entityType: "certificate_templates",
      entityId: id,
      before: { name: before.name, ...(input.layout ? { layout: before.layout } : {}) },
      after: { name: row.name, ...(input.layout ? { layout: row.layout } : {}) },
    });
    return { id: row.id };
  });
}

export async function replaceBackground(actor: Actor, id: string, bytes: Buffer) {
  const before = await findTemplate(id);
  const bg = await storeBackground(before.competitionId, bytes);
  try {
    await db.$transaction(async (tx) => {
      // Desain bawaan yang diberi latar menjadi template biasa: tata letak mulai dari bawaan.
      const layout = isBuiltin(before.backgroundFileKey) ? { layout: defaultCertificateLayout(bg.orientation) as unknown as Prisma.InputJsonValue } : {};
      await tx.certificateTemplate.update({ where: { id }, data: { backgroundFileKey: bg.key, ...layout } });
      await writeAudit(tx, {
        actor,
        action: "CERTIFICATE_TEMPLATE.UPDATE",
        entityType: "certificate_templates",
        entityId: id,
        before: { backgroundFileKey: before.backgroundFileKey },
        after: { backgroundFileKey: bg.key, width: bg.width, height: bg.height, bytes: bytes.length },
      });
    });
  } catch (err) {
    await removeBackground(bg.key);
    throw err;
  }
  await removeBackground(before.backgroundFileKey);
  return { id };
}

/** Aktifkan (menonaktifkan template lain dengan event + tipe sama) atau nonaktifkan. */
export async function setTemplateActive(actor: Actor, id: string, active: boolean) {
  const t = await findTemplate(id);
  if (active) {
    if (isBuiltin(t.backgroundFileKey)) throw invalidState("Desain bawaan dipakai otomatis bila tidak ada template aktif; tidak perlu diaktifkan.");
    if (!(await loadBackground(t.backgroundFileKey))) throw invalidState("Gambar latar template ini tidak ditemukan atau rusak. Unggah ulang latar sebelum mengaktifkan.");
  }
  return db.$transaction(async (tx) => {
    const others = active
      ? await tx.certificateTemplate.findMany({ where: { competitionId: t.competitionId, type: t.type, isActive: true, id: { not: id } }, select: { id: true } })
      : [];
    if (others.length) await tx.certificateTemplate.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: false } });
    await tx.certificateTemplate.update({ where: { id }, data: { isActive: active } });
    await writeAudit(tx, {
      actor,
      action: active ? "CERTIFICATE_TEMPLATE.ACTIVATE" : "CERTIFICATE_TEMPLATE.DEACTIVATE",
      entityType: "certificate_templates",
      entityId: id,
      before: { isActive: t.isActive },
      after: { isActive: active, deactivated: others.map((o) => o.id) },
    });
    return { id, isActive: active };
  });
}

export async function deleteTemplate(actor: Actor, id: string) {
  const t = await findTemplate(id);
  const used = await db.certificate.count({ where: { certificateTemplateId: id } });
  if (used) throw invalidState(`Template sudah dipakai ${used} sertifikat sehingga tidak bisa dihapus. Nonaktifkan saja.`);
  await db.$transaction(async (tx) => {
    await tx.certificateTemplate.delete({ where: { id } });
    await writeAudit(tx, {
      actor,
      action: "CERTIFICATE_TEMPLATE.DELETE",
      entityType: "certificate_templates",
      entityId: id,
      before: { competitionId: t.competitionId, type: t.type, name: t.name, isActive: t.isActive, backgroundFileKey: t.backgroundFileKey },
    });
  });
  await removeBackground(t.backgroundFileKey);
  return { id };
}

/** PDF contoh dengan data dummy memakai pembuat PDF yang sama dengan unduhan peserta. */
export async function previewTemplate(id: string, layoutOverride?: unknown) {
  const t = await findTemplate(id);
  const layout = layoutOverride !== undefined ? certificateLayoutSchema.parse(layoutOverride) : normalizeCertificateLayout(t.layout);
  const sample = { ...SAMPLE_CERTIFICATE_DATA, medalLabel: t.type === "WINNER" ? "Gold Medal" : "Peserta Aktif", predikat: t.type === "WINNER" ? "Gold" : "Peserta Aktif", nilai: t.type === "WINNER" ? "A+" : "B" };
  const background = await loadBackground(t.backgroundFileKey);
  const page = background ? renderTemplatePage(sample, background, layout) : renderDefaultPage(sample);
  return { buffer: page.toBuffer(), usedTemplate: !!background };
}

/**
 * Template untuk penerbitan: template aktif event + tipe; bila tidak ada, baris
 * "Desain bawaan" (dibuat sekali, nonaktif) agar sertifikat tetap punya template.
 */
export async function resolveIssuingTemplate(tx: Tx, actor: Actor, competitionId: string, type: TemplateType) {
  const active = await tx.certificateTemplate.findFirst({ where: { competitionId, type, isActive: true }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  if (active) return active.id;
  const builtin = await tx.certificateTemplate.findFirst({ where: { competitionId, type, backgroundFileKey: BUILTIN_BACKGROUND_KEY }, select: { id: true } });
  if (builtin) return builtin.id;
  const row = await tx.certificateTemplate.create({
    data: {
      competitionId,
      type,
      name: `Desain bawaan (${type === "WINNER" ? "Pemenang" : "Partisipasi"})`,
      backgroundFileKey: BUILTIN_BACKGROUND_KEY,
      layout: {},
      isActive: false,
    },
  });
  await writeAudit(tx, { actor, action: "CERTIFICATE_TEMPLATE.CREATE", entityType: "certificate_templates", entityId: row.id, after: { competitionId, type, name: row.name, builtin: true } });
  return row.id;
}

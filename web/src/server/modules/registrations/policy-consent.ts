import "server-only";
import { randomUUID } from "node:crypto";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import type { Actor } from "@/server/auth/session";

/**
 * Persetujuan buku panduan cukup SEKALI per peserta per event per versi dokumen.
 * Bukti permanennya dicatat di audit_logs (aksi POLICY.EVENT_CONSENT, entitas competitions/<id>,
 * afterData.documentVersion), karena policy_read_sessions tidak menyimpan event dan hanya
 * berupa tanda terima sekali pakai (30 menit) untuk satu pendaftaran.
 */
export const EVENT_CONSENT_ACTION = "POLICY.EVENT_CONSENT";
const RECEIPT_TTL_MS = 30 * 60 * 1000;

type Client = Tx | typeof db;

/** Waktu persetujuan pertama peserta untuk event + versi dokumen ini, atau null bila belum pernah. */
export async function findEventConsentAt(userId: string, competitionId: string, documentVersion: string, client: Client = db): Promise<Date | null> {
  const recorded = await client.auditLog.findFirst({
    where: {
      actorUserId: userId,
      action: EVENT_CONSENT_ACTION,
      entityType: "competitions",
      entityId: competitionId,
      afterData: { path: ["documentVersion"], equals: documentVersion },
    },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  if (recorded) return recorded.createdAt;

  // Data lama (sebelum pencatatan per event): pendaftaran ke event ini yang dikirim setelah
  // persetujuan versi aktif pasti memakai tanda terima versi tersebut untuk event ini.
  const profile = await client.participantProfile.findUnique({
    where: { userId },
    select: { privacyConsentAt: true, privacyPolicyVersion: true },
  });
  if (!profile?.privacyConsentAt || profile.privacyPolicyVersion !== documentVersion) return null;
  const registration = await client.registration.findFirst({
    where: { userId, competitionId, submittedAt: { gte: profile.privacyConsentAt } },
    select: { id: true },
  });
  return registration ? profile.privacyConsentAt : null;
}

/** Catat persetujuan event (idempoten) di dalam transaksi persetujuan. */
export async function recordEventConsent(tx: Tx, actor: Actor, competitionId: string, documentVersion: string, receiptId: string) {
  const existing = await tx.auditLog.findFirst({
    where: { actorUserId: actor.id, action: EVENT_CONSENT_ACTION, entityType: "competitions", entityId: competitionId, afterData: { path: ["documentVersion"], equals: documentVersion } },
    select: { id: true },
  });
  if (existing) return;
  await writeAudit(tx, { actor, action: EVENT_CONSENT_ACTION, entityType: "competitions", entityId: competitionId, after: { documentVersion, receiptId } });
}

/** Tanda terima baru yang sudah berstatus disetujui, untuk peserta yang pernah menyetujui event ini. */
export async function issueConsentReceipt(userId: string, documentVersion: string, now = new Date()) {
  const id = randomUUID();
  await db.policyReadSession.create({
    data: { id, userId, documentVersion, completedAt: now, consentedAt: now, expiresAt: new Date(now.getTime() + RECEIPT_TTL_MS) },
  });
  return id;
}

/** Status persetujuan untuk UI: tanda terima aktif di cookie dan/atau persetujuan permanen sebelumnya. */
export async function getEventConsentState(input: { userId: string; competitionId: string; documentVersion: string; sessionId?: string; cookieEventId?: string }) {
  const [receipt, consentedAt] = await Promise.all([
    input.sessionId && input.cookieEventId === input.competitionId
      ? db.policyReadSession.findFirst({
          where: { id: input.sessionId, userId: input.userId, documentVersion: input.documentVersion, consentedAt: { not: null }, consumedAt: null, expiresAt: { gt: new Date() } },
          select: { consentedAt: true },
        })
      : null,
    findEventConsentAt(input.userId, input.competitionId, input.documentVersion),
  ]);
  return { activeReceipt: receipt !== null, consentedAt: consentedAt ?? receipt?.consentedAt ?? null };
}

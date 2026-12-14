import { cookies } from "next/headers";
import { db } from "@/server/db";
import { getCurrentActor } from "@/server/auth/session";
import { getSetting } from "@/server/lib/settings";
import { findEventConsentAt, issueConsentReceipt, recordEventConsent } from "@/server/modules/registrations/policy-consent";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: "Origin tidak valid." }, { status: 403 });
  const actor = await getCurrentActor();
  if (!actor || actor.role !== "PARTICIPANT") return Response.json({ error: "Hanya peserta yang dapat menyetujui kebijakan." }, { status: 403 });

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Event yang dipilih tidak valid." }, { status: 400 }); }
  const competitionId = typeof body === "object" && body !== null && "competitionId" in body && typeof body.competitionId === "string" ? body.competitionId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(competitionId)) {
    return Response.json({ error: "Pilih event aktif sebelum menyetujui kebijakan." }, { status: 400 });
  }
  const now = new Date();
  const competition = await db.competition.findFirst({
    where: { id: competitionId, status: "PUBLISHED", registrationOpenAt: { lte: now }, registrationCloseAt: { gt: now } },
    select: { id: true },
  });
  if (!competition) return Response.json({ error: "Event yang dipilih sudah tidak aktif atau pendaftarannya ditutup." }, { status: 409 });

  const cookieStore = await cookies();
  const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 30 * 60 };
  const documentVersion = await getSetting("privacy.policy_version");

  // Sudah pernah menyetujui event + versi dokumen ini: tidak perlu centang ulang. Terbitkan tanda terima
  // baru (terikat user + versi; event lewat cookie ac_policy_event) agar pendaftaran memakai alur yang sama.
  const priorConsentAt = await findEventConsentAt(actor.id, competition.id, documentVersion);
  if (priorConsentAt) {
    const receiptId = await issueConsentReceipt(actor.id, documentVersion, now);
    cookieStore.set("ac_policy_read", receiptId, cookieOptions);
    cookieStore.set("ac_policy_event", competition.id, cookieOptions);
    return Response.json({ consented: true, documentVersion, competitionId: competition.id, consentedAt: priorConsentAt.toISOString() });
  }

  const sessionId = cookieStore.get("ac_policy_read")?.value;
  if (!sessionId) return Response.json({ error: "Sesi dokumen tidak ditemukan. Buka PDF terlebih dahulu." }, { status: 403 });
  if (cookieStore.get("ac_policy_open_event")?.value !== competition.id) {
    return Response.json({ error: "PDF belum dibuka untuk event yang dipilih. Buka kembali buku panduan event tersebut." }, { status: 403 });
  }

  try {
    await db.$transaction(async (tx) => {
      const result = await tx.policyReadSession.updateMany({
        where: { id: sessionId, userId: actor.id, documentVersion, consentedAt: null, consumedAt: null, expiresAt: { gt: now } },
        data: { consentedAt: now },
      });
      if (!result.count) {
        const existing = await tx.policyReadSession.findFirst({ where: { id: sessionId, userId: actor.id, documentVersion, consentedAt: { not: null }, consumedAt: null, expiresAt: { gt: now } }, select: { id: true } });
        if (!existing) throw new Error("POLICY_CONSENT_NOT_READY");
      } else {
        await tx.participantProfile.update({ where: { userId: actor.id }, data: { privacyConsentAt: now, privacyPolicyVersion: documentVersion } });
      }
      // Catatan permanen: persetujuan ini berlaku untuk event + versi dokumen ini seterusnya.
      await recordEventConsent(tx, actor, competition.id, documentVersion, sessionId);
    });
    cookieStore.set("ac_policy_event", competition.id, cookieOptions);
    return Response.json({ consented: true, documentVersion, competitionId: competition.id, consentedAt: now.toISOString() });
  } catch (error) {
    if (error instanceof Error && error.message === "POLICY_CONSENT_NOT_READY") {
      return Response.json({ error: "Sesi PDF belum valid atau sudah kedaluwarsa. Buka kembali dari halaman Event." }, { status: 409 });
    }
    console.error("[policy-consent] failed", error);
    return Response.json({ error: "Persetujuan kebijakan belum berhasil disimpan." }, { status: 500 });
  }
}

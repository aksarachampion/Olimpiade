import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/server/db";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { getCurrentActor } from "@/server/auth/session";
import { Breadcrumb } from "../steps";
import { RegistrationWizard } from "./registration-wizard";
import { getSetting } from "@/server/lib/settings";
import { getProfile, isProfileComplete } from "@/server/modules/profile/service";
import { getEventConsentState } from "@/server/modules/registrations/policy-consent";

export const metadata: Metadata = { title: "Pendaftaran" };

export default async function DaftarPage({ searchParams }: PageProps<"/event/daftar">) {
  const params = await searchParams;
  const requestedPackage = params.jenis === "gratis" ? "gratis" : params.jenis === "vip" ? "vip" : undefined;
  const eventIdParam = params.eventId;
  const requestedEventIdFromUrl = typeof eventIdParam === "string" ? eventIdParam : undefined;
  if (eventIdParam !== undefined && (!requestedEventIdFromUrl || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedEventIdFromUrl))) redirect("/event");
  const cookieStore = await cookies();
  const policyReadSessionId = cookieStore.get("ac_policy_read")?.value;
  const consentEventId = cookieStore.get("ac_policy_event")?.value;
  const requestedEventId = requestedEventIdFromUrl ?? consentEventId;
  const actor = await getCurrentActor();
  if (!actor || actor.role !== "PARTICIPANT") redirect("/event");
  const participantProfile = await getProfile(actor.id);
  if (!isProfileComplete(participantProfile)) redirect("/profil");

  const policyVersion = await getSetting("privacy.policy_version");
  // Tanda terima aktif untuk event ini, atau persetujuan sebelumnya untuk event + versi dokumen yang sama.
  const consentState = requestedEventId
    ? await getEventConsentState({ userId: actor.id, competitionId: requestedEventId, documentVersion: policyVersion, sessionId: policyReadSessionId, cookieEventId: consentEventId })
    : null;
  const consent = consentState && (consentState.activeReceipt || consentState.consentedAt);

  if (!consent) return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-3xl border border-line bg-surface p-6 sm:p-8">
      <h1 className="text-xl font-bold">Baca buku panduan sebelum mendaftar</h1>
      <p className="text-sm leading-relaxed text-ink-muted">Persetujuan belum tercatat untuk event ini. Buka PDF di halaman Pilih Event, tutup kembali PDF, lalu setujui kebijakan agar dapat melanjutkan.</p>
      <Link href={`/event${requestedEventId ? `?eventId=${encodeURIComponent(requestedEventId)}${requestedPackage ? `&jenis=${requestedPackage}` : ""}` : requestedPackage ? `?jenis=${requestedPackage}` : ""}#buku-panduan`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-blue px-4 text-sm font-bold text-white">Kembali ke buku panduan</Link>
    </section>
  );

  const now = new Date();
  const competition = await db.competition.findFirst({
    where: {
      ...(requestedEventId ? { id: requestedEventId } : excludeDemoCompetitions),
      status: "PUBLISHED",
      registrationOpenAt: { lte: now },
      registrationCloseAt: { gt: now },
    },
    orderBy: { registrationOpenAt: "desc" },
    select: { id: true, name: true },
  });
  if (!competition) redirect(requestedEventId ? `/event?eventId=${encodeURIComponent(requestedEventId)}` : "/event");
  const initialType = requestedPackage === "gratis" ? "FREE" : "VIP";
  const twibbonUrl = await getSetting("registration.twibbon_url");

  return (
    <>
      <header className="flex flex-col gap-1">
        <Breadcrumb
          items={[
            { label: "Beranda", href: "/beranda" },
            { label: "Pilih Event", href: "/event" },
            { label: "Pendaftaran" },
          ]}
        />
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
          Daftar {competition.name}
        </h1>
      </header>

      <RegistrationWizard
        key={`${competition.id}:${initialType}`}
        competitionId={competition.id}
        initialType={initialType}
        twibbonUrl={twibbonUrl}
        resume={params.lanjut === "1"}
        typeChosen={!!requestedPackage}
      />
    </>
  );
}

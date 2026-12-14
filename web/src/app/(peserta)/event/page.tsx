import type { Metadata } from "next";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import Link from "next/link";
import { cookies } from "next/headers";
import { Icon } from "@/components/ui/icon";
import { Badge, IconTile } from "@/components/ui/primitives";
import { formatRupiah, type LevelKey } from "@/lib/sample/event";
import { db } from "@/server/db";
import { getCurrentActor } from "@/server/auth/session";
import { getSetting } from "@/server/lib/settings";
import { WibClock } from "@/components/layout/wib-clock";
import { GuideCard, SubjectsByLevel } from "./event-interactive";
import { MySubjectsCard } from "./my-subjects-card";
import { Breadcrumb, Steps } from "./steps";
import { ParticipantAgenda } from "./participant-agenda";

export const metadata: Metadata = { title: "Pilih Event" };

/** Persetujuan buku panduan untuk event ini masih berlaku (sama dengan syarat di halaman /event/daftar). */
async function hasActiveEventConsent(eventId: string) {
  const actor = await getCurrentActor();
  if (!actor || actor.role !== "PARTICIPANT") return false;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get("ac_policy_read")?.value;
  if (!sessionId || cookieStore.get("ac_policy_event")?.value !== eventId) return false;
  const documentVersion = await getSetting("privacy.policy_version");
  const consent = await db.policyReadSession.findFirst({
    where: { id: sessionId, userId: actor.id, documentVersion, consentedAt: { not: null }, consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return consent !== null;
}

export default async function EventPage({ searchParams }: PageProps<"/event">) {
  const params = await searchParams;
  const eventIdParam = params.eventId;
  const requestedEventId = typeof eventIdParam === "string" ? eventIdParam : undefined;
  const invalidEventId = eventIdParam !== undefined && (!requestedEventId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedEventId));
  const requestedPackage = params.jenis === "gratis" ? "FREE" : params.jenis === "vip" ? "VIP" : null;
  const now = new Date();
  const competition = invalidEventId ? null : await db.competition.findFirst({
    where: { ...(requestedEventId ? { id: requestedEventId } : excludeDemoCompetitions), status: "PUBLISHED", registrationOpenAt: { lte: now }, registrationCloseAt: { gt: now } },
    orderBy: { registrationOpenAt: "desc" },
    include: { subjects: { where: { status: "SCHEDULED", subject: { isActive: true } }, select: { id: true, durationMinutes: true, questionCount: true, windowStartAt: true, startCloseAt: true, windowEndAt: true, subject: { select: { name: true, educationLevel: { select: { code: true } } } } } } },
  });
  const granted = competition ? await db.registration.count({ where: { competitionId: competition.id, kisiGrantedAt: { not: null } } }) : 0;
  const alreadyConsented = competition && requestedPackage ? await hasActiveEventConsent(competition.id) : false;
  type ScheduleItem = { id: string; name: string; durationMinutes: number; questionCount: number; windowStartAt: string; startCloseAt: string; windowEndAt: string };
  const subjectsByLevel: Record<LevelKey, ScheduleItem[]> = { SD: [], SMP: [], SMA: [], PT: [] };
  // ID pendaftaran mapel milik peserta yang login (dipakai untuk tombol Mulai Ujian).
  const actor = await getCurrentActor();
  const myRegs = actor && competition ? await db.registrationSubject.findMany({ where: { registration: { userId: actor.id, competitionId: competition.id, status: "ACTIVE" } }, select: { id: true, competitionSubjectId: true } }) : [];
  const myExamIds: Record<string, string> = Object.fromEntries(myRegs.map((r) => [r.competitionSubjectId, r.id]));
  for (const item of competition?.subjects ?? []) {
    const code = item.subject.educationLevel.code;
    const key: LevelKey | null = code === "SD" || code === "SMP" || code === "SMA" ? code : code === "UNIVERSITAS" ? "PT" : null;
    if (key) subjectsByLevel[key].push({ id: item.id, name: item.subject.name, durationMinutes: item.durationMinutes, questionCount: item.questionCount, windowStartAt: item.windowStartAt.toISOString(), startCloseAt: item.startCloseAt.toISOString(), windowEndAt: item.windowEndAt.toISOString() });
  }
  const formatDate = (date: Date | null) => date ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(date) : "Belum ditentukan";
  const quota = competition?.kisiQuota ?? 0;
  const facts = [
    { label: "Jadwal ujian", value: `${formatDate(competition?.eventStartAt ?? null)} – ${formatDate(competition?.eventEndAt ?? null)}` },
    { label: "Pendaftaran ditutup", value: formatDate(competition?.registrationCloseAt ?? null) },
    { label: "Jalur Gratis", value: competition?.freeRegistrationEnabled ? `Maks. ${competition.maxSubjectsFree} mapel` : "Tidak tersedia" },
    { label: "Jalur VIP", value: competition?.vipRegistrationEnabled ? `${formatRupiah(Number(competition.vipPrice))} · maks. ${competition.maxSubjectsVip}` : "Tidak tersedia" },
  ];
  return (
    <>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <Breadcrumb items={[{ label: "Beranda", href: "/beranda" }, { label: "Pilih Event" }]} />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Pilih Event</h1>
          <p className="text-sm text-ink-muted">
            Pilih event, baca buku panduan, lalu lanjutkan ke pendaftaran.
          </p>
        </div>
        <WibClock />
      </header>

      <Steps
        label="Tahapan pendaftaran"
        steps={[
          { label: "Pilih event", state: "current" },
          { label: "Baca buku panduan", state: "next" },
          { label: "Jenis pendaftaran", state: "next" },
          { label: "Pilih mapel", state: "next" },
        ]}
      />

      <ParticipantAgenda />

      <section className="grid items-stretch gap-5 xl:grid-cols-[2fr_1fr]">
        <article className="flex flex-col overflow-hidden rounded-3xl border border-line bg-surface">
          <div className="bg-hero-gradient relative flex flex-col gap-2.5 overflow-hidden p-6 text-white sm:p-7">
            <span aria-hidden="true" className="absolute -top-[70px] -right-[50px] size-60 rounded-full bg-white/12" />
            <Badge tone={competition ? "lime" : "blue"} className="relative self-start">{competition ? "Pendaftaran dibuka" : "Belum ada event aktif"}</Badge>
            <h2 className="relative text-2xl font-semibold tracking-tight sm:text-[28px]">
              {competition?.name ?? "Belum ada event yang dibuka"}
            </h2>
            <p className="relative text-sm font-medium">{competition?.description ?? "Informasi event berikutnya akan diumumkan panitia."}</p>
          </div>

          <div className="flex flex-1 flex-col gap-5 p-5 sm:px-7 sm:py-6">
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {facts.map((f) => (
                <div key={f.label} className="flex flex-col gap-1 rounded-2xl bg-canvas px-4 py-3.5">
                  <dt className="text-xs font-semibold text-ink-muted">{f.label}</dt>
                  <dd className="text-[15px] font-bold">{f.value}</dd>
                </div>
              ))}
            </dl>

            <div className="grid gap-3 sm:grid-cols-2">
              {competition?.freeRegistrationEnabled ? <Link
                href={`/event?eventId=${encodeURIComponent(competition.id)}&jenis=gratis#buku-panduan`}
                className="group flex flex-col gap-1.5 rounded-2xl border border-line p-4 transition hover:border-brand-blue hover:shadow-sm"
              >
                <span className="flex items-center justify-between">
                  <span className="text-[15px] font-bold">Gratis</span>
                  <span className="tabular text-lg font-semibold">Rp0</span>
                </span>
                <span className="text-[13px] leading-normal text-ink-muted">
                  Maksimal {competition.maxSubjectsFree} mapel. Syarat: follow Instagram, unggah twibbon, tag minimal 5 teman di
                  komentar, share poster ke Story, dan bagikan ke 3 grup. Ditinjau panitia. Tambah mapel +
                  {formatRupiah(Number(competition.vipExtraSubjectPrice))}/mapel setelah batas.
                </span>
                <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[13px] font-bold text-brand-blue-deep group-hover:underline">
                  Daftar Gratis <Icon name="arrowRight" size={15} />
                </span>
              </Link> : <span aria-disabled="true" className="flex flex-col gap-1.5 rounded-2xl border border-line p-4 opacity-60"><b>Jalur Gratis tidak tersedia</b><span className="text-[13px] text-ink-muted">Belum dibuka oleh panitia.</span></span>}
              {competition?.vipRegistrationEnabled ? <Link
                href={`/event?eventId=${encodeURIComponent(competition.id)}&jenis=vip#buku-panduan`}
                className="group flex flex-col gap-1.5 rounded-2xl border-2 border-brand-blue bg-brand-blue-tint p-[15px] transition hover:shadow-sm"
              >
                <span className="flex items-center justify-between">
                  <span className="text-[15px] font-bold">VIP</span>
                  <span className="tabular text-lg font-semibold text-brand-blue-deep">
                    {formatRupiah(Number(competition.vipPrice))}
                  </span>
                </span>
                <span className="text-[13px] leading-normal text-ink-muted">
                  Sudah dapat {competition.vipIncludedSubjects} mapel, +{formatRupiah(Number(competition.vipExtraSubjectPrice))} tiap tambah 1 mapel
                  (maks. {competition.maxSubjectsVip}). Bayar dengan QRIS; aktif setelah lunas diverifikasi.
                </span>
                <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[13px] font-bold text-brand-blue-deep group-hover:underline">
                  Daftar VIP <Icon name="arrowRight" size={15} />
                </span>
              </Link> : <span aria-disabled="true" className="flex flex-col gap-1.5 rounded-2xl border border-line p-4 opacity-60"><b>Jalur VIP tidak tersedia</b><span className="text-[13px] text-ink-muted">Belum dibuka oleh panitia.</span></span>}
            </div>

            {competition && <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-lime-soft p-4 text-brand-navy">
              <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-brand-lime">
                <Icon name="book" size={20} />
              </span>
              <span className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
                <span className="text-sm font-bold">
                  Bonus kisi-kisi gratis untuk {quota} pendaftar pertama!
                </span>
                <span className="text-[13px]">
                  VIP dapat {competition?.kisiVipCount ?? 0} mapel, Gratis {competition?.kisiFreeCount ?? 0} mapel — pilih sendiri mapelnya.
                </span>
              </span>
              <span className="tabular rounded-full bg-brand-navy px-3 py-1.5 text-xs font-bold text-white">
                Sisa {Math.max(0, quota - granted)} kuota
              </span>
            </div>}

            <p className="text-xs text-ink-muted">
              Mapel Penalaran (Perguruan Tinggi) berdurasi 90 menit. Pembayaran tidak dapat
              dikembalikan.
            </p>
          </div>
        </article>

        <GuideCard key={`${competition?.id ?? "none"}:${requestedPackage ?? ""}`} eventId={competition?.id ?? null} initialPackage={requestedPackage} alreadyConsented={alreadyConsented} />
      </section>

      <MySubjectsCard />

      <SubjectsByLevel subjectsByLevel={subjectsByLevel} myExamIds={myExamIds} serverNow={new Date().toISOString()} />

      <section className="flex flex-wrap items-center gap-4 rounded-3xl border border-dashed border-line-strong bg-surface p-6 sm:p-7">
        <IconTile tone="gray" className="size-12 rounded-[14px]">
          <Icon name="calendar" />
        </IconTile>
        <span className="flex flex-[1_1_240px] flex-col gap-0.5">
          <span className="text-[15px] font-bold">Belum ada event lain yang dibuka</span>
          <span className="text-[13px] text-ink-muted">
            Event berikutnya akan diumumkan di Beranda dan media sosial Aksara Champion.
          </span>
        </span>
      </section>
    </>
  );
}

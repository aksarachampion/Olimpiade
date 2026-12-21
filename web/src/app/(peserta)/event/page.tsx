import type { Metadata } from "next";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import Link from "next/link";
import { cookies } from "next/headers";
import { Icon } from "@/components/ui/icon";
import { Badge, IconTile } from "@/components/ui/primitives";
import { formatRupiah, type LevelKey } from "@/lib/sample/event";
import { isHttpGroupLink } from "@/lib/competition-policies";
import { db } from "@/server/db";
import { getCurrentActor } from "@/server/auth/session";
import { getSetting } from "@/server/lib/settings";
import { getEventConsentState } from "@/server/modules/registrations/policy-consent";
import { guidebookAvailable } from "@/server/modules/competitions/guidebook";
import { WibClock } from "@/components/layout/wib-clock";
import { GuideCard, GuideReaderButton, SubjectsByLevel } from "./event-interactive";
import { MySubjectsCard } from "./my-subjects-card";
import { Breadcrumb, Steps } from "./steps";
import { ParticipantAgenda } from "./participant-agenda";

export const metadata: Metadata = { title: "Pilih Event" };

/**
 * Status persetujuan buku panduan untuk event ini (sama dengan syarat di halaman /event/daftar):
 * tanda terima aktif di cookie, atau persetujuan sebelumnya untuk event + versi dokumen yang sama.
 */
async function eventConsentStatus(eventId: string, userId: string | undefined, documentVersion: string, cookieStore: Awaited<ReturnType<typeof cookies>>) {
  if (!userId) return { active: false, consentedAt: null };
  const state = await getEventConsentState({
    userId,
    competitionId: eventId,
    documentVersion,
    sessionId: cookieStore.get("ac_policy_read")?.value,
    cookieEventId: cookieStore.get("ac_policy_event")?.value,
  });
  return { active: state.activeReceipt, consentedAt: state.consentedAt?.toISOString() ?? null };
}

/** Kartu paket: netral secara default; tampil terpilih hanya setelah peserta memilih paket (?jenis=...). */
function packageCardClass(selected: boolean) {
  return `group flex flex-col gap-1.5 rounded-2xl p-4 transition hover:border-brand-blue hover:shadow-sm focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${selected ? "border-2 border-brand-blue bg-brand-blue-tint p-[15px]" : "border border-line bg-surface"}`;
}

export default async function EventPage({ searchParams }: PageProps<"/event">) {
  const params = await searchParams;
  const eventIdParam = params.eventId;
  const requestedEventId = typeof eventIdParam === "string" ? eventIdParam : undefined;
  const invalidEventId = eventIdParam !== undefined && (!requestedEventId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedEventId));
  const requestedPackage = params.jenis === "gratis" ? "FREE" : params.jenis === "vip" ? "VIP" : null;
  const now = new Date();
  // Semua event terbit yang pendaftarannya belum lewat + aktor + profil dijalankan paralel.
  const [listed, actor, cookieStore, documentVersion] = await Promise.all([
    db.competition.findMany({
      where: { ...excludeDemoCompetitions, status: "PUBLISHED", registrationCloseAt: { gt: now } },
      orderBy: [{ registrationOpenAt: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, description: true, registrationOpenAt: true, registrationCloseAt: true, eventStartAt: true, eventEndAt: true, _count: { select: { subjects: true } } },
    }),
    getCurrentActor(),
    cookies(),
    getSetting("privacy.policy_version"),
  ]);
  const openEvents = listed.filter((e) => e.registrationOpenAt && e.registrationOpenAt <= now);
  const upcomingEvents = listed.filter((e) => !e.registrationOpenAt || e.registrationOpenAt > now);
  const [competition, myProfile, myRegistrations] = await Promise.all([
    invalidEventId
      ? Promise.resolve(null)
      : db.competition.findFirst({
          where: { ...(requestedEventId ? { id: requestedEventId } : { id: { in: openEvents.map((e) => e.id) } }), status: "PUBLISHED", registrationOpenAt: { lte: now }, registrationCloseAt: { gt: now } },
          orderBy: { registrationOpenAt: "asc" },
          include: { subjects: { where: { status: "SCHEDULED", subject: { isActive: true } }, select: { id: true, durationMinutes: true, questionCount: true, windowStartAt: true, startCloseAt: true, windowEndAt: true, subject: { select: { name: true, educationLevel: { select: { code: true, name: true, eligibleLevelCodes: true } } } } } } },
        }),
    actor ? db.participantProfile.findUnique({ where: { userId: actor.id }, select: { educationLevel: { select: { code: true, name: true } } } }) : Promise.resolve(null),
    actor && listed.length > 0
      ? db.registration.findMany({ where: { userId: actor.id, competitionId: { in: listed.map((e) => e.id) }, status: { not: "CANCELLED" } }, select: { competitionId: true, status: true, registrationType: true } })
      : Promise.resolve([]),
  ]);
  const participantId = actor?.role === "PARTICIPANT" ? actor.id : undefined;
  const [consent, myRegs] = await Promise.all([
    competition ? eventConsentStatus(competition.id, participantId, documentVersion, cookieStore) : Promise.resolve({ active: false, consentedAt: null }),
    actor && competition
      ? db.registrationSubject.findMany({ where: { registration: { userId: actor.id, competitionId: competition.id, status: "ACTIVE" } }, select: { id: true, competitionSubjectId: true } })
      : Promise.resolve([]),
  ]);
  type ScheduleItem = { id: string; name: string; durationMinutes: number; questionCount: number; windowStartAt: string; startCloseAt: string; windowEndAt: string };
  const subjectsByLevel: Record<LevelKey, ScheduleItem[]> = { SD: [], SMP: [], SMA: [], PT: [] };
  const myLevelCode = myProfile?.educationLevel?.code ?? null;
  const myLevelKey: LevelKey | null = myLevelCode === "SD" || myLevelCode === "SMP" || myLevelCode === "SMA" ? myLevelCode : myLevelCode === "UNIVERSITAS" ? "PT" : null;
  const myRegByEvent = new Map(myRegistrations.map((r) => [r.competitionId, r]));
  const activeReg = competition ? myRegByEvent.get(competition.id) : undefined;
  const registered = activeReg?.status === "ACTIVE";
  const myExamIds: Record<string, string> = Object.fromEntries(myRegs.map((r) => [r.competitionSubjectId, r.id]));
  const levelKeyOf = (code: string): LevelKey | null => (code === "SD" || code === "SMP" || code === "SMA" ? code : code === "UNIVERSITAS" ? "PT" : null);
  for (const item of competition?.subjects ?? []) {
    const level = item.subject.educationLevel;
    const key = levelKeyOf(level.code);
    const times = { durationMinutes: item.durationMinutes, questionCount: item.questionCount, windowStartAt: item.windowStartAt.toISOString(), startCloseAt: item.startCloseAt.toISOString(), windowEndAt: item.windowEndAt.toISOString() };
    if (key) subjectsByLevel[key].push({ id: item.id, name: item.subject.name, ...times });
    // Jenjang tambahan (mis. "Umum"): tampil di tab tiap jenjang yang boleh ikut, dengan nama jenjangnya.
    else for (const k of new Set(level.eligibleLevelCodes.map(levelKeyOf).filter((x): x is LevelKey => !!x))) {
      subjectsByLevel[k].push({ id: item.id, name: `${item.subject.name} (${level.name})`, ...times });
    }
  }
  const formatDate = (date: Date | null) => date ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(date) : "Belum ditentukan";
  const facts = [
    { label: "Jadwal ujian", value: `${formatDate(competition?.eventStartAt ?? null)} – ${formatDate(competition?.eventEndAt ?? null)}` },
    { label: "Pendaftaran ditutup", value: formatDate(competition?.registrationCloseAt ?? null) },
    { label: "Jalur Gratis", value: competition?.freeRegistrationEnabled ? `${Math.min(5, competition.maxSubjectsFree)} mapel gratis · maks. ${competition.maxSubjectsFree}` : "Tidak tersedia" },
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

      {!registered && <Steps
        label="Tahapan pendaftaran"
        steps={[
          { label: "Pilih event", state: "current" },
          { label: "Baca buku panduan", state: "next" },
          { label: "Jenis pendaftaran", state: "next" },
          { label: "Pilih mapel", state: "next" },
        ]}
      />}

      <ParticipantAgenda userId={actor?.id ?? null} levelCode={myLevelCode} levelName={myProfile?.educationLevel?.name ?? null} />

      {openEvents.length > 1 && (
        <section aria-labelledby="pilih-event-title" className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <h2 id="pilih-event-title" className="text-lg font-bold">Event yang sedang dibuka</h2>
            <span className="text-xs text-ink-muted">{openEvents.length} event · pilih salah satu</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {openEvents.map((e) => {
              const on = e.id === competition?.id;
              const mine = myRegByEvent.get(e.id);
              return (
                <Link
                  key={e.id}
                  href={`/event?eventId=${encodeURIComponent(e.id)}`}
                  aria-current={on ? "true" : undefined}
                  scroll={false}
                  className={`group flex flex-col gap-2 rounded-2xl p-4 transition hover:border-brand-blue hover:shadow-sm ${on ? "border-2 border-brand-blue bg-brand-blue-tint p-[15px]" : "border border-line bg-surface"}`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-[15px] font-bold">{e.name}</span>
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {mine?.status === "ACTIVE" ? <Badge tone="green">Terdaftar</Badge> : mine ? <Badge tone="amber">Belum selesai</Badge> : null}
                      {on ? <Badge tone="blue">Dipilih</Badge> : !mine && <Badge tone="lime">Dibuka</Badge>}
                    </span>
                  </span>
                  <span className="text-[13px] text-ink-muted">
                    Ujian {formatDate(e.eventStartAt)} · tutup {formatDate(e.registrationCloseAt)} · {e._count.subjects} mapel
                  </span>
                  {!on && (
                    <span className="mt-auto inline-flex items-center gap-1 text-[13px] font-bold text-brand-blue-deep group-hover:underline">
                      Lihat event <Icon name="arrowRight" size={15} />
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className={`grid items-stretch gap-5 ${registered ? "" : "xl:grid-cols-[2fr_1fr]"}`}>
        <article className="flex flex-col overflow-hidden rounded-3xl border border-line bg-surface">
          <div className="bg-hero-gradient relative flex flex-col gap-2.5 overflow-hidden p-6 text-white sm:p-7">
            <span aria-hidden="true" className="absolute -top-[70px] -right-[50px] size-60 rounded-full bg-white/12" />
            <Badge tone={competition ? "lime" : "blue"} className="relative self-start">{registered ? "Kamu sudah terdaftar" : competition ? "Pendaftaran dibuka" : "Belum ada event aktif"}</Badge>
            {competition?.groupLink && isHttpGroupLink(competition.groupLink) && (
              <a
                href={competition.groupLink}
                target="_blank"
                rel="noopener noreferrer"
                className="relative inline-flex min-h-9 items-center gap-1.5 self-start rounded-full bg-white/15 px-3.5 text-sm font-bold text-white underline-offset-4 hover:bg-white/25 hover:underline"
              >
                <Icon name="chat" size={16} /> Gabung grup WhatsApp event <Icon name="arrowUpRight" size={14} />
              </a>
            )}
            <h2 className="relative text-2xl font-semibold tracking-tight sm:text-[28px]">
              {competition?.name ?? "Belum ada event yang dibuka"}
            </h2>
            <p className="relative text-sm font-medium">{competition?.description ?? "Informasi event berikutnya akan diumumkan panitia."}</p>
          </div>

          <div className="flex flex-1 flex-col gap-5 p-5 sm:px-7 sm:py-6">
            <dl className={`grid grid-cols-2 gap-3 ${registered ? "" : "md:grid-cols-4"}`}>
              {(registered ? facts.slice(0, 2) : facts).map((f) => (
                <div key={f.label} className="flex flex-col gap-1 rounded-2xl bg-canvas px-4 py-3.5">
                  <dt className="text-xs font-semibold text-ink-muted">{f.label}</dt>
                  <dd className="text-[15px] font-bold">{f.value}</dd>
                </div>
              ))}
            </dl>

            {registered && competition ? (
              <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-success-soft p-4">
                <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-surface text-success"><Icon name="check" /></span>
                <span className="flex flex-[1_1_240px] flex-col gap-0.5">
                  <span className="text-[15px] font-bold">Terdaftar jalur {activeReg?.registrationType === "VIP" ? "VIP" : "Gratis"} · aktif</span>
                  <span className="text-[13px] text-ink-muted">Pendaftaranmu di event ini sudah selesai. Mapel, jadwal, dan tombol ujian ada di bawah.</span>
                </span>
                <GuideReaderButton eventId={competition.id} available={guidebookAvailable(competition.guidebookFileKey)} />
              </div>
            ) : <div className="grid gap-3 sm:grid-cols-2">
              {competition?.freeRegistrationEnabled ? <Link
                href={`/event?eventId=${encodeURIComponent(competition.id)}&jenis=gratis#buku-panduan`}
                aria-current={requestedPackage === "FREE" ? "true" : undefined}
                className={packageCardClass(requestedPackage === "FREE")}
              >
                <span className="flex items-center justify-between">
                  <span className="text-[15px] font-bold">Gratis</span>
                  <span className="tabular text-lg font-semibold">Rp0</span>
                </span>
                <span className="text-[13px] leading-normal text-ink-muted">
                  {Math.min(5, competition.maxSubjectsFree)} mapel pertama gratis
                  {competition.maxSubjectsFree > 5 ? <>, mapel ke-6 sampai ke-{competition.maxSubjectsFree} +{formatRupiah(Number(competition.vipExtraSubjectPrice))}/mapel</> : null}.
                  Syarat: follow Instagram, unggah twibbon, tag minimal 5 teman di komentar, share poster ke Story, dan
                  bagikan ke 3 grup. Ditinjau panitia.
                </span>
                <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[13px] font-bold text-brand-blue-deep group-hover:underline">
                  Daftar Gratis <Icon name="arrowRight" size={15} />
                </span>
              </Link> : <span aria-disabled="true" className="flex flex-col gap-1.5 rounded-2xl border border-line p-4 opacity-60"><b>Jalur Gratis tidak tersedia</b><span className="text-[13px] text-ink-muted">Belum dibuka oleh panitia.</span></span>}
              {competition?.vipRegistrationEnabled ? <Link
                href={`/event?eventId=${encodeURIComponent(competition.id)}&jenis=vip#buku-panduan`}
                aria-current={requestedPackage === "VIP" ? "true" : undefined}
                className={packageCardClass(requestedPackage === "VIP")}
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
            </div>}

            <p className="text-xs text-ink-muted">
              Mapel Penalaran (Perguruan Tinggi) berdurasi 90 menit. Pembayaran tidak dapat
              dikembalikan.
            </p>
          </div>
        </article>

        {!registered && <GuideCard key={`${competition?.id ?? "none"}:${requestedPackage ?? ""}`} eventId={competition?.id ?? null} initialPackage={requestedPackage} alreadyConsented={consent.active} consentedAt={consent.consentedAt} guidebookAvailable={competition ? guidebookAvailable(competition.guidebookFileKey) : true} />}
      </section>

      <MySubjectsCard eventId={competition?.id ?? null} />

      <SubjectsByLevel subjectsByLevel={subjectsByLevel} myExamIds={myExamIds} serverNow={new Date().toISOString()} defaultLevel={myLevelKey} />

      {upcomingEvents.length > 0 ? (
        <section aria-labelledby="segera-title" className="flex flex-col gap-3">
          <h2 id="segera-title" className="text-lg font-bold">Segera dibuka</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {upcomingEvents.map((e) => (
              <article key={e.id} className="flex flex-col gap-2 rounded-2xl border border-dashed border-line-strong bg-surface p-4">
                <span className="flex items-start justify-between gap-2">
                  <span className="text-[15px] font-bold">{e.name}</span>
                  <Badge tone="gray">Segera</Badge>
                </span>
                {e.description && <span className="text-[13px] text-ink-muted">{e.description}</span>}
                <span className="text-[13px] font-semibold">Pendaftaran dibuka {formatDate(e.registrationOpenAt)}</span>
                <span className="text-xs text-ink-muted">Ujian {formatDate(e.eventStartAt)} – {formatDate(e.eventEndAt)}</span>
              </article>
            ))}
          </div>
        </section>
      ) : openEvents.length <= 1 && (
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
      )}
    </>
  );
}

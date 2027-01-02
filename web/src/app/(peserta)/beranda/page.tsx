import { Mascot } from "@/components/brand/mascot";
import type { Metadata } from "next";
import Link from "next/link";
import { WibClock } from "@/components/layout/wib-clock";
import { PageHeader } from "@/components/layout/page-header";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  IconTile,
  ProgressBar,
} from "@/components/ui/primitives";
import { formatRupiah } from "@/lib/sample/event";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import CountUp from "@/components/reactbits/CountUp";
import { JourneyPanel, type JourneyData } from "@/components/peserta/journey-panel";
import { LiquidAsciiTrophy } from "@/components/motion/liquid-ascii-trophy";
import { getSetting } from "@/server/lib/settings";
import { listMyExams } from "@/server/modules/exams/service";
import { getProfile } from "@/server/modules/profile/service";
import { AksaBanner } from "./aksa-banner";
import { getBalance } from "@/server/modules/loyalty/service";
import { listMyCertificates } from "@/server/modules/certificates/service";
import { listAnnouncementsForUser } from "@/server/modules/announcements/service";
import { summarize } from "../pengumuman/format";
import {
  getCurrentRegistration,
  registrationStatusText,
  registrationTypeLabel,
  type CurrentRegistration,
} from "@/server/modules/registrations/current-registration";

export const metadata: Metadata = { title: "Beranda" };

export default async function BerandaPage() {
  const user = await requireParticipant();
  const firstName = user.name.split(" ")[0];
  const actor = await getCurrentActor();
  if (!actor) throw new Error("Sesi tidak ditemukan.");

  const [profile, registration, loyaltyPoints, certificates, announcements, opensBeforeMinutes] = await Promise.all([
    getProfile(actor.id),
    getCurrentRegistration(actor.id),
    getBalance(actor.id),
    listMyCertificates(actor.id),
    listAnnouncementsForUser(actor.id),
    getSetting("exam.open_before_minutes"),
  ]);
  const myExams = registration ? (await listMyExams(actor.id)).filter((e) => e.competitionSubject.competitionId === registration.competitionId) : [];
  const issuedCertificates = certificates.filter((c) => c.status === "ISSUED").length;
  const levelName = registration?.educationLevel.name ?? profile?.educationLevel?.name ?? null;

  // Jadwal mapel dari pendaftaran yang sedang berjalan (kode = ID pendaftaran mapel, dipakai di /ujian/[kode]).
  const exams = (registration?.subjects ?? []).map((s) => ({
    code: s.id,
    shortCode: s.competitionSubject.subject.code,
    name: s.competitionSubject.subject.name,
    startsAt: s.competitionSubject.windowStartAt.toISOString(),
    durationMinutes: s.competitionSubject.durationMinutes,
    questionCount: s.competitionSubject.questionCount,
  }));
  const journeyView: JourneyData | null = registration
    ? {
        profileCompletedAt: null,
        eventChosenAt: registration.createdAt.toISOString(),
        registeredAt: registration.activatedAt?.toISOString() ?? null,
        registrationType: registration.registrationType,
        registrationState:
          registration.status === "ACTIVE" ? "verified" : registration.status === "REJECTED" ? "rejected" : "pending",
        paymentVerifying: registration.verifyingCount > 0,
        resultsAt: registration.competition.resultAnnounceAt?.toISOString() ?? null,
        opensBeforeMinutes,
        exams,
      }
    : null;

  return (
    <>
      <PageHeader
        title={`Halo, ${firstName}`}
        subtitle={
          registration
            ? [registration.competition.name, levelName].filter(Boolean).join(" · ")
            : levelName
              ? `Belum terdaftar di event · ${levelName}`
              : "Belum terdaftar di event"
        }
        showBack={false}
      >
        <WibClock />
      </PageHeader>

      <AksaBanner registration={registration} exams={myExams} />

      {/* Status bar Terdaftar → Ujian → Selesai + hero hitung mundur (berjalan tiap detik). */}
      <JourneyPanel data={journeyView} aside={<RegistrationStatus registration={registration} levelName={levelName} />} />

      {/* FC-03: tiga cabang utama dashboard (UI-PAR-01). */}
      <section
        aria-label="Menu utama"
        className="grid gap-4 md:grid-cols-3 md:gap-5"
      >
        <BranchCard
          href="/event"
          icon="calendar"
          tone="blue"
          title="Pilih Event"
          text="Lihat event yang dibuka, baca buku panduan, dan daftar mapel."
        />
        <BranchCard
          href="/merchandise"
          icon="bag"
          tone="lime"
          title="Menu Merchandise"
          text="Kaos, tumbler, dan koleksi resmi. Checkout di Orderonline.id."
        />
        <BranchCard
          href="/loyalti"
          icon="star"
          tone="navy"
          title="Leaderboard Poin Loyalti"
          text={`Kamu punya ${loyaltyPoints.toLocaleString("id-ID")} poin loyalti.`}
        />
      </section>

      <section
        aria-label="Ringkasan"
        className="grid gap-4 sm:grid-cols-3 sm:gap-5"
      >
        <StatCard
          icon="clipboard"
          label="Mapel terdaftar"
          value={registration ? registration.subjects.length : 0}
          hint={registration ? `dari maksimal ${registration.maxSubjects} mapel` : "Belum terdaftar di event"}
        />
        <StatCard
          icon="star"
          tone="lime"
          label="Poin loyalti"
          value={loyaltyPoints}
          hint="Lihat riwayat di menu Poin Loyalti"
        />
        <StatCard
          icon="medal"
          label="Sertifikat"
          value={issuedCertificates}
          hint={issuedCertificates > 0 ? "siap diunduh" : "Belum ada sertifikat terbit"}
        />
      </section>

      <section className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-2">
            <CardHeader
              title="Jadwal mapel saya"
              className="pb-2"
              action={
                <Link
                  href="/kompetisi"
                  className="text-sm font-bold text-brand-blue-deep hover:text-ink"
                >
                  Lihat semua
                </Link>
              }
            />
            {exams.length === 0 ? (
              <div className="flex flex-col items-start gap-3 border-t border-line-soft py-4">
                <p className="text-sm text-ink-muted">
                  {registration
                    ? "Belum ada mapel di pendaftaranmu."
                    : "Belum ada jadwal. Daftar event dan pilih mapel untuk melihat jadwal ujianmu di sini."}
                </p>
                <ButtonLink href="/event" variant="outline">
                  Pilih event
                </ButtonLink>
              </div>
            ) : (
              <ul>
                {exams.map((s) => (
                  <li
                    key={s.code}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-soft py-3"
                  >
                    <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-brand-blue-soft text-[13px] font-semibold text-brand-blue-deep">
                      {(s.shortCode || s.name).slice(0, 3).toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-[1_1_140px] flex-col gap-0.5">
                      <span className="text-[15px] font-bold">{s.name}</span>
                      <span className="text-xs text-ink-muted">
                        {s.questionCount} soal · {s.durationMinutes} menit
                      </span>
                    </span>
                    <span className="flex-[1_1_150px] text-[13px] font-semibold">
                      {scheduleLabel(s.startsAt)}
                    </span>
                    {registration?.status === "ACTIVE" ? (
                      <Badge tone="blue">Terjadwal</Badge>
                    ) : (
                      <Badge tone="amber">Menunggu aktivasi</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="flex flex-col gap-4">
            <CardHeader
              title="Pengumuman"
              action={
                announcements.length > 0 ? (
                  <Link
                    href="/pengumuman"
                    className="text-sm font-bold text-brand-blue-deep hover:text-ink"
                  >
                    Semua
                  </Link>
                ) : undefined
              }
            />
            {announcements.length > 0 && (
              <div className="flex items-end gap-3">
                <Mascot pose="toa" sizes="96px" className="w-20 flex-none" />
                <p className="mb-3 rounded-2xl rounded-bl-none bg-brand-blue-soft px-3 py-2 text-[13px] font-bold">Ada kabar dari panitia, cek yuk!</p>
              </div>
            )}
            {announcements.length === 0 ? (
              <p className="text-sm text-ink-muted">Belum ada pengumuman untukmu.</p>
            ) : (
              announcements.slice(0, 3).map((a) => (
                <Link
                  key={a.id}
                  href={`/pengumuman/${a.slug}`}
                  className="-m-2 flex items-start gap-3.5 rounded-2xl p-2 transition hover:bg-canvas"
                >
                  <IconTile className="size-10">
                    <Icon name="info" />
                  </IconTile>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-bold">{a.title}</span>
                    <span className="line-clamp-2 text-[13px] leading-normal text-ink-muted">
                      {summarize(a.body, 160)}
                    </span>
                  </span>
                </Link>
              ))
            )}
          </Card>
        </div>

        <div className="grid min-w-0 gap-5 sm:grid-cols-2 xl:grid-cols-1">
          {/* Ajakan upgrade hanya untuk peserta jalur gratis. */}
          {registration?.registrationType === "FREE" && (
            <Card className="flex flex-col gap-3 sm:col-span-2 xl:col-span-1">
              <div className="flex items-start justify-between gap-3">
                <Badge tone="lime">
                  VIP
                </Badge>
                <Mascot pose="vip" alt="Aksa memegang tiket VIP" sizes="150px" float className="-mt-2 w-[130px] sm:w-[150px]" />
              </div>
              <h2 className="text-lg font-semibold tracking-tight">
                Aktif instan dengan VIP
              </h2>
              <p className="text-sm text-ink-muted">
                Tanpa menunggu tinjauan panitia, plus kartu VIP digital.
              </p>
              <ButtonLink
                href="/event/daftar"
                variant="navy"
                className="self-start"
              >
                Upgrade ke VIP
              </ButtonLink>
            </Card>
          )}
          <Card className="flex flex-col gap-4">
            <CardHeader
              title="Sertifikat"
              action={
                <Link
                  href="/sertifikat"
                  className="text-sm font-medium text-brand-blue-deep hover:text-ink"
                >
                  Semua
                </Link>
              }
            />
            <div className="flex items-center gap-3.5 rounded-2xl bg-canvas p-3.5">
              <IconTile tone="lime" className="size-11 rounded-2xl">
                <Icon name="medal" />
              </IconTile>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">
                  {issuedCertificates > 0
                    ? `${issuedCertificates} sertifikat siap diunduh`
                    : "Belum ada sertifikat"}
                </span>
                <span className="text-xs text-ink-muted">
                  {issuedCertificates > 0
                    ? "Unduh dalam format PDF"
                    : "Sertifikat terbit setelah hasil ujian diumumkan."}
                </span>
              </span>
            </div>
            {issuedCertificates > 0 && (
              <ButtonLink href="/sertifikat" variant="outline" className="w-full">
                <Icon name="download" size={18} /> Unduh sertifikat
              </ButtonLink>
            )}
          </Card>
        </div>
      </section>

      <MotivationBanner eventName={registration?.competition.name ?? null} />
    </>
  );
}

function BranchCard({
  href,
  icon,
  tone,
  title,
  text,
}: {
  href: string;
  icon: IconName;
  tone: "blue" | "lime" | "navy";
  title: string;
  text: string;
}) {
  const styles = {
    blue: "bg-brand-blue text-white",
    lime: "bg-brand-lime text-brand-navy",
    navy: "bg-brand-navy text-white",
  }[tone];
  return (
    <Link
      href={href}
      className={`group relative flex min-h-[176px] flex-col justify-between gap-6 overflow-hidden rounded-[28px] p-6 transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(37,41,67,0.18)] ${styles}`}
    >
      <span
        aria-hidden
        className="absolute -right-8 -bottom-10 size-36 rounded-full bg-white/10 transition-transform duration-500 group-hover:scale-125"
      />
      <span className="relative flex items-center justify-between">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15">
          <Icon name={icon} size={24} />
        </span>
        <span className="flex size-10 items-center justify-center rounded-full bg-white/15 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
          <Icon name="arrowUpRight" size={18} />
        </span>
      </span>
      <span className="relative flex flex-col gap-1">
        <span className="text-xl leading-tight font-semibold tracking-tight">
          {title}
        </span>
        <span className="text-[13px] leading-snug opacity-85">{text}</span>
      </span>
    </Link>
  );
}

/** Seksi motivasi sebelum footer: ilustrasi ASCII piala, medali, sertifikat. */
function MotivationBanner({ eventName }: { eventName: string | null }) {
  return (
    <section className="relative grid items-center overflow-hidden rounded-3xl bg-brand-navy text-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <div className="relative z-10 flex flex-col gap-4 p-6 sm:p-8">
        <Badge tone="lime" className="self-start">
          Motivasi hari ini
        </Badge>
        <h2 className="text-2xl leading-tight font-semibold tracking-tight sm:text-[28px]">
          Piala, medali, dan sertifikat sudah menunggumu.
        </h2>
        <p className="text-sm leading-relaxed text-brand-mist">
          Siapkan dirimu untuk setiap mapel, kerjakan dengan tenang, dan raih
          podium{eventName ? ` di ${eventName}` : " di Aksara Champion"}.
        </p>
        <div className="flex flex-wrap gap-2.5">
          {eventName ? (
            <ButtonLink href="/kompetisi" variant="lime">
              Lihat jadwal ujian <Icon name="arrowRight" size={18} />
            </ButtonLink>
          ) : (
            <ButtonLink href="/event" variant="lime">
              Pilih event <Icon name="arrowRight" size={18} />
            </ButtonLink>
          )}
          <ButtonLink href="/hasil" variant="outlineLight">
            Hasil & sertifikat
          </ButtonLink>
        </div>
      </div>
      <LiquidAsciiTrophy className="block h-[220px] w-full touch-pan-y sm:h-[300px] lg:h-[340px]" />
    </section>
  );
}

const fmtSchedule = new Intl.DateTimeFormat("id-ID", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jakarta",
});

/** "2026-12-27T08:00+07:00" → "Sab, 27 Des · 08.00 WIB" */
function scheduleLabel(iso: string) {
  const parts = Object.fromEntries(
    fmtSchedule.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  return `${parts.weekday}, ${parts.day} ${parts.month} · ${parts.hour}.${parts.minute} WIB`;
}

function RegistrationStatus({
  registration,
  levelName,
}: {
  registration: CurrentRegistration | null;
  levelName: string | null;
}) {
  if (!registration) {
    return (
      <Card className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-semibold text-ink-muted">
              Status pendaftaran
            </span>
            <span className="text-[17px] font-bold">Belum terdaftar</span>
          </div>
          <Badge tone="gray">Belum terdaftar</Badge>
        </div>
        <p className="text-[13px] leading-relaxed text-ink-muted">
          Kamu belum mendaftar di event mana pun. Pilih event yang sedang dibuka untuk mulai.
        </p>
        {levelName && (
          <dl className="flex flex-col gap-2.5 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-ink-muted">Jenjang</dt>
              <dd className="font-bold">{levelName}</dd>
            </div>
          </dl>
        )}
        <Link
          href="/event"
          className="mt-auto inline-flex items-center gap-1.5 text-sm font-bold text-brand-blue-deep hover:text-ink"
        >
          Pilih event <Icon name="arrowRight" size={18} />
        </Link>
      </Card>
    );
  }

  const active = registration.status === "ACTIVE";
  const count = registration.subjects.length;
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] font-semibold text-ink-muted">
            Status pendaftaran
          </span>
          <span className="text-[17px] font-bold">{registration.competition.name}</span>
        </div>
        <Badge tone={active ? "green" : registration.status === "REJECTED" ? "red" : "amber"}>
          {registrationStatusText(registration)} · {registrationTypeLabel[registration.registrationType]}
        </Badge>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between text-[13px]">
          <span className="text-ink-muted">Mapel dipilih</span>
          <span className="font-bold">
            {count} dari {registration.maxSubjects}
          </span>
        </div>
        <ProgressBar label="Mapel dipilih" value={count} max={Math.max(1, registration.maxSubjects)} />
      </div>
      <dl className="flex flex-col gap-2.5 text-[13px]">
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted">Pembayaran</dt>
          <dd>
            <PaymentLabel registration={registration} />
          </dd>
        </div>
        {levelName && (
          <div className="flex justify-between">
            <dt className="text-ink-muted">Jenjang</dt>
            <dd className="font-bold">{levelName}</dd>
          </div>
        )}
      </dl>
      <Link
        href={active ? "/kompetisi" : "/event/daftar"}
        className="mt-auto inline-flex items-center gap-1.5 text-sm font-bold text-brand-blue-deep hover:text-ink"
      >
        Lihat detail pendaftaran <Icon name="arrowRight" size={18} />
      </Link>
    </Card>
  );
}

/** Ringkasan pembayaran dari tabel payments (bukan data contoh). */
function PaymentLabel({ registration }: { registration: CurrentRegistration }) {
  const { paidAmount, pendingCount, pendingAmount, verifyingCount, verifyingAmount } = registration;
  const unpaidAmount = pendingAmount - verifyingAmount;
  return (
    <span className="flex flex-col items-end gap-0.5 text-right">
      {paidAmount > 0 ? (
        <Link href="/pembayaran" className="font-bold text-success hover:underline">
          Lunas · {formatRupiah(paidAmount)}
        </Link>
      ) : registration.registrationType === "FREE" && Number(registration.priceAmount) === 0 ? (
        <span className="font-bold">Gratis</span>
      ) : registration.status === "ACTIVE" ? (
        <span className="font-bold">Tidak ada tagihan</span>
      ) : pendingCount === 0 ? (
        <Link href="/pembayaran" className="font-bold text-warning hover:underline">
          Belum dibayar
        </Link>
      ) : null}
      {pendingCount > verifyingCount && (
        <Link href="/pembayaran" className="text-xs font-bold text-warning hover:underline">
          {formatRupiah(unpaidAmount)} menunggu dibayar
        </Link>
      )}
      {verifyingCount > 0 && (
        <Link href="/pembayaran" className="text-xs font-bold text-warning hover:underline">
          {formatRupiah(verifyingAmount)} sedang diverifikasi
        </Link>
      )}
    </span>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  tone = "blue",
}: {
  icon: IconName;
  label: string;
  value: number | React.ReactNode;
  hint: React.ReactNode;
  tone?: "blue" | "lime";
}) {
  return (
    <Card className="flex items-center gap-3.5 p-5!">
      <IconTile tone={tone} className="size-12 rounded-2xl">
        <Icon name={icon} />
      </IconTile>
      <span className="flex flex-col gap-0.5">
        <span className="text-[13px] text-ink-muted">{label}</span>
        <span className="tabular text-[26px] leading-tight font-semibold tracking-tight">
          {typeof value === "number" ? <CountUp to={value} separator="." duration={1.2} /> : value}
        </span>
        <span className="text-xs text-ink-muted">{hint}</span>
      </span>
    </Card>
  );
}

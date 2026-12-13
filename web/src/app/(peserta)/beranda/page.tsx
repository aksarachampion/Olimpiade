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
} from "@/components/ui/primitives";
import { announcements, currentEvent, journey, stats } from "@/lib/sample-data";
import { requireParticipant } from "@/server/auth/session";
import CountUp from "@/components/reactbits/CountUp";
import { JourneyPanel } from "@/components/peserta/journey-panel";
import { LivePaymentLabel, LiveSubjectCount, LiveSubjectHint, LiveSubjectProgress } from "@/components/peserta/vip-live";
import { LiquidAsciiTrophy } from "@/components/motion/liquid-ascii-trophy";
import { getCurrentActor } from "@/server/auth/session";
import { listMyExams } from "@/server/modules/exams/service";

export const metadata: Metadata = { title: "Beranda" };

export default async function BerandaPage() {
  const user = await requireParticipant();
  const firstName = user.name.split(" ")[0];
  const actor = await getCurrentActor();
  // Ujian nyata dari database; link memakai ID pendaftaran mapel (bukan kode sampel).
  const myExams = actor ? await listMyExams(actor.id) : [];
  const journeyView = {
    ...journey,
    exams: myExams.map((e) => ({
      code: e.registrationSubjectId,
      name: e.competitionSubject.subject.name,
      startsAt: e.competitionSubject.windowStartAt.toISOString(),
      durationMinutes: e.competitionSubject.durationMinutes,
    })),
  };

  return (
    <>
      <PageHeader
        title={`Halo, ${firstName}`}
        subtitle={`${currentEvent.name} · ${currentEvent.level}`}
        showBack={false}
      >
        <WibClock />
      </PageHeader>

      {/* Status bar Terdaftar → Ujian → Selesai + hero hitung mundur (berjalan tiap detik). */}
      <JourneyPanel data={journeyView} aside={<RegistrationStatus />} />

      {/* Ringkasan angka */}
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
          text={`Kamu di peringkat #${stats.loyaltyRank} dengan ${stats.loyaltyPoints.toLocaleString("id-ID")} poin.`}
        />
      </section>

      <section
        aria-label="Ringkasan"
        className="grid gap-4 sm:grid-cols-3 sm:gap-5"
      >
        <StatCard
          icon="clipboard"
          label="Mapel terdaftar"
          value={<LiveSubjectCount />}
          hint={<LiveSubjectHint />}
        />
        <StatCard
          icon="star"
          tone="lime"
          label="Poin loyalti"
          value={stats.loyaltyPoints}
          hint={`Peringkat #${stats.loyaltyRank} di leaderboard`}
        />
        <StatCard
          icon="medal"
          label="Sertifikat"
          value={stats.certificates}
          hint="dari event sebelumnya"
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
            <ul>
              {journeyView.exams.map((s) => (
                <li
                  key={s.code}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-soft py-3"
                >
                  <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-brand-blue-soft text-[13px] font-semibold text-brand-blue-deep">
                    {s.code.toUpperCase()}
                  </span>
                  <span className="flex min-w-0 flex-[1_1_140px] flex-col gap-0.5">
                    <span className="text-[15px] font-bold">{s.name}</span>
                    <span className="text-xs text-ink-muted">
                      30 soal · {s.durationMinutes} menit
                    </span>
                  </span>
                  <span className="flex-[1_1_150px] text-[13px] font-semibold">
                    {scheduleLabel(s.startsAt)}
                  </span>
                  <Badge tone="blue">Terjadwal</Badge>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="flex flex-col gap-4">
            <CardHeader title="Pengumuman" />
            {announcements.map((a) => (
              <div key={a.title} className="flex items-start gap-3.5">
                <IconTile className="size-10">
                  <Icon name={a.icon} />
                </IconTile>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-bold">{a.title}</span>
                  <span className="text-[13px] leading-normal text-ink-muted">
                    {a.body}
                  </span>
                </span>
              </div>
            ))}
          </Card>
        </div>

        <div className="grid min-w-0 gap-5 sm:grid-cols-2 xl:grid-cols-1">
          {/* Kartu VIP dihapus dari Beranda. Peserta jalur gratis tetap melihat ajakan upgrade. */}
          {currentEvent.tier !== "VIP" && (
            <Card className="flex flex-col gap-3 sm:col-span-2 xl:col-span-1">
              <Badge tone="lime" className="self-start">
                VIP
              </Badge>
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
              title="Sertifikat tersedia"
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
                  {stats.certificates} sertifikat dari event sebelumnya
                </span>
                <span className="text-xs text-ink-muted">
                  Siap diunduh dalam PDF
                </span>
              </span>
            </div>
            <ButtonLink href="/sertifikat" variant="outline" className="w-full">
              <Icon name="download" size={18} /> Unduh sertifikat
            </ButtonLink>
          </Card>
        </div>
      </section>

      <MotivationBanner />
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
function MotivationBanner() {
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
          podium di {currentEvent.name}.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <ButtonLink href="/kompetisi" variant="lime">
            Lihat jadwal ujian <Icon name="arrowRight" size={18} />
          </ButtonLink>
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
  timeZone: "Asia/Jakarta",
});

/** "2026-12-27T08:00+07:00" → "Sab, 27 Des · 08.00 WIB" */
function scheduleLabel(iso: string) {
  const parts = Object.fromEntries(
    fmtSchedule.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  return `${parts.weekday}, ${parts.day} ${parts.month} · ${parts.hour}.${parts.minute} WIB`;
}

function RegistrationStatus() {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold text-ink-muted">
            Status pendaftaran
          </span>
          <span className="text-[17px] font-bold">{currentEvent.name}</span>
        </div>
        <Badge tone="green">
          {currentEvent.status} · {currentEvent.tier}
        </Badge>
      </div>
      <LiveSubjectProgress />
      <dl className="flex flex-col gap-2.5 text-[13px]">
        <div className="flex justify-between">
          <dt className="text-ink-muted">Pembayaran</dt>
          <dd>
            <LivePaymentLabel />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-muted">Jenjang</dt>
          <dd className="font-bold">{currentEvent.level}</dd>
        </div>
      </dl>
      <Link
        href="/kompetisi"
        className="mt-auto inline-flex items-center gap-1.5 text-sm font-bold text-brand-blue-deep hover:text-ink"
      >
        Lihat detail pendaftaran <Icon name="arrowRight" size={18} />
      </Link>
    </Card>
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

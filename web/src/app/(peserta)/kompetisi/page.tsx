import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { AksaEmote } from "@/components/brand/aksa-emote";
import { Mascot } from "@/components/brand/mascot";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink, Card, Note } from "@/components/ui/primitives";
import { examRules } from "@/lib/sample/kompetisi";
import { getCurrentActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { listMyExams } from "@/server/modules/exams/service";
import {
  getCurrentRegistration,
  registrationStatusText,
  registrationTypeLabel,
} from "@/server/modules/registrations/current-registration";
import { DeviceCheck } from "./device-check";
import { KisiCard } from "./kisi-card";

export const metadata: Metadata = { title: "Kompetisi Saya" };

const difficultyLabel = { EASY: "Easy", MEDIUM: "Medium", HARD: "Hard", VERY_HARD: "Very Hard" } as const;

const fmtWib = (d: Date) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(d);

/** Dua huruf "TO" untuk mapel Try Out, tanpa ikut tanda baca. */
const initials = (name: string) => name.slice(0, 3).replace(/[^A-Za-z0-9]+$/, "").toUpperCase();

function ExamMeta({ startAt, questions, minutes }: { startAt: Date; questions: number; minutes: number }) {
  const items = [["calendar", fmtWib(startAt)], ["clipboard", `${questions} soal`], ["clock", `${minutes} menit`]] as const;
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-muted">
      {items.map(([icon, text]) => (
        <span key={icon} className="inline-flex items-center gap-1.5">
          <Icon name={icon} size={14} /> {text}
        </span>
      ))}
    </span>
  );
}

export default async function KompetisiPage() {
  // Mapel nyata dari pendaftaran aktif; link ujian memakai ID pendaftaran mapel.
  const actor = await getCurrentActor();
  const [allExams, registration] = actor
    ? await Promise.all([listMyExams(actor.id), getCurrentRegistration(actor.id)])
    : [[], null];
  // Hanya mapel dari event yang sedang ditampilkan (pendaftaran lain tetap ada di riwayat).
  const exams = registration ? allExams.filter((e) => e.competitionSubject.competitionId === registration.competitionId) : allExams;
  const [scoringRules, vipBenefit] = registration
    ? await Promise.all([
        db.scoringRule.findMany({ where: { competitionId: registration.competitionId }, orderBy: { numberFrom: "asc" } }),
        registration.registrationType === "VIP" && registration.status === "ACTIVE"
          ? db.vipEarlyBenefit.findUnique({ where: { registrationId: registration.id }, select: { eligible: true, accessStatus: true, grantedAt: true, ordinal: true } })
          : Promise.resolve(null),
      ])
    : [[], null];
  const statusBadge = registration
    ? `${registrationTypeLabel[registration.registrationType]} · ${registrationStatusText(registration)}`
    : null;
  const badgeTone = registration?.status === "ACTIVE" ? "green" : registration?.status === "REJECTED" ? "red" : "amber";
  const ready = exams.find((e) => e.phase === "OPEN" || e.phase === "IN_PROGRESS" || e.phase === "LOBBY");
  const upcoming = exams.filter((e) => e.phase === "UPCOMING");
  const finished = exams.filter((e) => e.phase === "DONE" || e.phase === "MISSED");
  return (
    <>
      <PageHeader
        title="Kompetisi Saya"
        subtitle={
          registration
            ? [registration.competition.name, registration.educationLevel.name].join(" · ")
            : "Kamu belum terdaftar di event mana pun."
        }
        showSearch={false}
      >
        {statusBadge && (
          // Badge selalu inline-flex, jadi "hidden" di className-nya kalah; sembunyikan lewat pembungkus.
          <span className="hidden sm:inline-flex">
            <Badge tone={badgeTone} className="px-3 py-2">
              {statusBadge}
            </Badge>
          </span>
        )}
      </PageHeader>

      {statusBadge && (
        <div className="flex flex-wrap items-center gap-2.5 sm:hidden">
          <Badge tone={badgeTone} className="px-3 py-2">
            {statusBadge}
          </Badge>
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <section aria-label="Mapel saya" className="flex min-w-0 flex-col gap-3.5">
          <div className="bg-hero-gradient relative mt-4 flex items-end gap-3 rounded-3xl text-white sm:gap-6">
            <span aria-hidden="true" className="absolute top-5 right-6 hidden text-2xl text-[#ffc94d] sm:block">✦</span>
            {/* Aksa sengaja sedikit keluar dari tepi atas banner. */}
            <Mascot pose="bintang" alt="Aksa memegang buku" sizes="210px" preload className="aksa-hidup ml-2 w-24 flex-none sm:-mt-4 sm:ml-5 sm:w-52" />
            <div className="flex min-w-0 flex-col items-start gap-3 self-center py-5 pr-5 sm:pr-10">
              <p className="rounded-full bg-white px-4 py-1.5 text-base font-bold text-[#0b1240]">Hai, Champion! 👋</p>
              <p className="text-sm leading-relaxed sm:text-base">
                Baca tata tertib dan cek perangkatmu sebelum mulai. Kerjakan dengan tenang, teliti tiap soal, dan perhatikan waktunya.
              </p>
            </div>
          </div>

          {/* Mapel yang siap dikerjakan */}
          {ready ? (
            <article className="flex flex-wrap items-center gap-5 rounded-3xl bg-brand-navy p-5 text-white sm:p-6">
              <span className="flex size-14 flex-none items-center justify-center rounded-2xl bg-brand-lime text-[15px] font-semibold text-brand-navy">
                {initials(ready.competitionSubject.subject.name)}
              </span>
              <span className="flex min-w-0 flex-[1_1_220px] flex-col gap-1.5">
                <span className="text-xs font-bold text-brand-lime">
                  {ready.phase === "OPEN" || ready.phase === "IN_PROGRESS" ? "SIAP DIMULAI" : "MENUNGGU JADWAL"}
                </span>
                <span className="text-xl font-semibold">{ready.competitionSubject.subject.name}</span>
                <span className="text-[13px] text-brand-mist">
                  {fmtWib(ready.competitionSubject.windowStartAt)} · {ready.competitionSubject.questionCount} soal ·{" "}
                  {ready.competitionSubject.durationMinutes} menit
                </span>
              </span>
              <ButtonLink
                href={`/ujian/${ready.registrationSubjectId}`}
                variant="lime"
                className="min-h-12 w-full px-[22px] text-[15px] font-semibold sm:w-auto"
              >
                Mulai ujian <Icon name="arrowRight" size={18} />
              </ButtonLink>
            </article>
          ) : !registration ? (
            <Card className="flex flex-col items-start gap-3 rounded-[20px]">
              <h2 className="text-base font-bold">Belum terdaftar</h2>
              <p className="text-sm text-ink-muted">
                Daftar event dan pilih mapel untuk melihat jadwal ujianmu di sini.
              </p>
              <ButtonLink href="/event" variant="navy">
                Pilih event <Icon name="arrowRight" size={18} />
              </ButtonLink>
            </Card>
          ) : registration.status !== "ACTIVE" ? (
            <Card className="flex flex-col items-start gap-3 rounded-[20px]">
              <h2 className="text-base font-bold">Pendaftaran belum aktif</h2>
              <p className="text-sm text-ink-muted">
                {registration.status === "AWAITING_PAYMENT"
                  ? registration.verifyingCount > 0
                    ? "Bukti pembayaranmu sedang diverifikasi panitia. Jadwal ujian muncul setelah pembayaran disetujui."
                    : "Selesaikan pembayaran agar jadwal ujianmu aktif."
                  : registration.status === "REJECTED"
                    ? "Ada syarat yang perlu diperbaiki sebelum pendaftaranmu aktif."
                    : "Pendaftaranmu sedang ditinjau panitia. Jadwal ujian muncul setelah pendaftaran aktif."}
              </p>
              <ButtonLink href="/event/daftar" variant="outline">
                Lihat status pendaftaran
              </ButtonLink>
            </Card>
          ) : (
            <Card className="flex items-center gap-3 rounded-[20px] p-4 text-sm text-ink-muted sm:p-5">
              <Icon name="calendar" size={28} className="flex-none text-brand-blue" />
              <p className="min-w-0 flex-1">
                {upcoming.length > 0 ? "Belum ada ujian yang dibuka saat ini. Ruang ujian dibuka sesuai jadwal di bawah." : "Tidak ada ujian terjadwal yang tersisa untuk pendaftaranmu."}
              </p>
              <AksaEmote mood="ngantuk" sizes="150px" className="mt-10 mr-4 w-24 flex-none sm:w-36" />
            </Card>
          )}

          {/* Mapel yang belum dibuka */}
          {upcoming.map((e) => (
            <article
              key={e.registrationSubjectId}
              className="flex flex-wrap items-center gap-4 rounded-[20px] border border-line bg-surface px-5 py-[18px]"
            >
              <span className="flex size-12 flex-none items-center justify-center rounded-[14px] bg-brand-blue-soft text-[13px] font-semibold text-brand-blue-deep">
                {initials(e.competitionSubject.subject.name)}
              </span>
              <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-1">
                <span className="text-base font-bold">{e.competitionSubject.subject.name}</span>
                <ExamMeta startAt={e.competitionSubject.windowStartAt} questions={e.competitionSubject.questionCount} minutes={e.competitionSubject.durationMinutes} />
              </span>
              <span className="flex flex-wrap items-center gap-2.5">
                <Badge tone="blue" className="px-3">
                  Terjadwal
                </Badge>
                <span
                  aria-disabled="true"
                  className="inline-flex min-h-11 items-center rounded-xl bg-canvas px-4 text-[13px] font-bold text-ink-muted"
                >
                  Belum dibuka
                </span>
              </span>
            </article>
          ))}

          {/* Mapel yang sudah dikerjakan / terlewat: tetap ditampilkan agar peserta tahu statusnya. */}
          {finished.map((e) => (
            <article
              key={e.registrationSubjectId}
              className="flex flex-wrap items-center gap-4 rounded-[20px] border border-line bg-surface px-5 py-[18px]"
            >
              <span className="flex size-12 flex-none items-center justify-center rounded-[14px] bg-canvas text-[13px] font-semibold text-ink-muted">
                {initials(e.competitionSubject.subject.name)}
              </span>
              <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-1">
                <span className="text-base font-bold">{e.competitionSubject.subject.name}</span>
                <ExamMeta startAt={e.competitionSubject.windowStartAt} questions={e.competitionSubject.questionCount} minutes={e.competitionSubject.durationMinutes} />
              </span>
              <Badge tone={e.phase === "DONE" ? "green" : "gray"} className="gap-1.5 px-3">
                {e.phase === "DONE" && <Icon name="check" size={14} />}
                {e.phase === "DONE" ? "Sudah dikumpulkan" : "Terlewat"}
              </Badge>
            </article>
          ))}

          {/* Komposisi soal (dari aturan penilaian event; disembunyikan bila belum diatur panitia) */}
          {scoringRules.length > 0 && (
            <Card className="flex flex-col gap-3.5 rounded-[20px] sm:p-5">
              <h2 className="text-base font-bold">Komposisi soal tiap mapel</h2>
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                {scoringRules.map((r) => (
                  <div key={r.id} className="flex flex-col gap-1 rounded-[14px] bg-canvas p-3.5">
                    <span className="text-xs font-semibold text-ink-muted">
                      No. {r.numberFrom}–{r.numberTo} · {difficultyLabel[r.difficulty]}
                    </span>
                    <span className="text-lg font-semibold">{r.points} poin</span>
                    {r.wrongPoints !== 0 && (
                      <span className="text-xs text-ink-muted">Salah: {r.wrongPoints} poin</span>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-[13px] leading-relaxed text-ink-muted">
                {scoringRules.some((r) => r.wrongPoints !== 0)
                  ? "Jawaban kosong bernilai 0."
                  : "Jawaban salah atau kosong bernilai 0."}{" "}
                Jika nilai sama, peringkat ditentukan oleh waktu pengerjaan tercepat.
              </p>
            </Card>
          )}
        </section>

        <aside className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
          {registration && vipBenefit?.eligible && (
            <Card id="kisi-vip" className="relative flex scroll-mt-24 flex-col gap-3 overflow-hidden bg-warning-soft md:col-span-2 xl:col-span-1">
              <Mascot pose="vip" sizes="130px" className="aksa-hidup pointer-events-none absolute top-2 right-1 w-24 sm:w-28" />
              <span className="flex min-h-24 items-center gap-3 pr-24 sm:pr-28">
                <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-[#ffc94d] text-[#0b1240]"><Icon name="star" /></span>
                <span className="flex flex-col">
                  <h2 className="text-[17px] font-bold">Kisi-kisi VIP</h2>
                  <span className="text-xs text-ink-muted">Benefit VIP awal · urutan #{vipBenefit.ordinal}</span>
                </span>
              </span>
              {vipBenefit.accessStatus === "GRANTED" ? (
                <>
                  <p className="text-[13px] leading-relaxed text-ink-muted">Materi kisi-kisi {registration.competition.name} sudah tersedia. Gunakan untuk persiapan, jangan disebarkan.</p>
                  <a href={`/api/vip/material?competitionId=${registration.competitionId}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white hover:bg-brand-blue-deep">
                    <Icon name="book" size={18} /> Buka kisi-kisi (PDF)
                  </a>
                </>
              ) : (
                <Note className="rounded-xl p-3 text-xs">Kamu termasuk penerima kisi-kisi. Materinya sedang disiapkan panitia; kamu akan dapat notifikasi saat sudah bisa dibuka.</Note>
              )}
            </Card>
          )}
          {registration && <div className="md:col-span-2 xl:col-span-1"><KisiCard /></div>}
          <DeviceCheck />

          <Card id="panduan" className="flex scroll-mt-24 flex-col gap-3">
            <h2 className="text-[17px] font-bold">Aturan ujian</h2>
            <ul className="list-disc pl-[18px] text-[13px] leading-[1.7]">
              {examRules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <Note className="rounded-xl p-3 text-xs">
              Tidak tersedia bantuan teknis langsung saat ujian. Pastikan
              perangkat dan koneksi siap sebelum mulai.
            </Note>
          </Card>
        </aside>
      </div>
    </>
  );
}

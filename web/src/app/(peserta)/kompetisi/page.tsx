import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink, Card, Note } from "@/components/ui/primitives";
import { currentEvent } from "@/lib/sample-data";
import { examRules, questionComposition } from "@/lib/sample/kompetisi";
import { getCurrentActor } from "@/server/auth/session";
import { listMyExams } from "@/server/modules/exams/service";
import { AddedSubjectList } from "./added-subject-list";
import { DeviceCheck } from "./device-check";

export const metadata: Metadata = { title: "My Competition" };

const fmtWib = (d: Date) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(d);

export default async function KompetisiPage() {
  // Mapel nyata dari pendaftaran aktif; link ujian memakai ID pendaftaran mapel.
  const actor = await getCurrentActor();
  const exams = actor ? await listMyExams(actor.id) : [];
  const ready = exams.find((e) => e.phase === "OPEN" || e.phase === "IN_PROGRESS" || e.phase === "LOBBY");
  const upcoming = exams.filter((e) => e.phase === "UPCOMING");
  return (
    <>
      <PageHeader
        title="My Competition"
        subtitle={`${currentEvent.name} · ${currentEvent.level}`}
        showSearch={false}
      >
        <Badge tone="green" className="hidden px-3 py-2 sm:inline-flex">
          {currentEvent.tier} · {currentEvent.status}
        </Badge>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2.5 sm:hidden">
        <Badge tone="green" className="px-3 py-2">
          {currentEvent.tier} · {currentEvent.status}
        </Badge>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <section aria-label="Mapel saya" className="flex min-w-0 flex-col gap-3.5">
          {/* Mapel yang siap dikerjakan */}
          {ready ? (
            <article className="flex flex-wrap items-center gap-5 rounded-3xl bg-brand-navy p-5 text-white sm:p-6">
              <span className="flex size-14 flex-none items-center justify-center rounded-2xl bg-brand-lime text-[15px] font-semibold text-brand-navy">
                {ready.competitionSubject.subject.name.slice(0, 3).toUpperCase()}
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
          ) : (
            <Card className="rounded-[20px] text-sm text-ink-muted">Belum ada ujian yang dibuka untuk akunmu.</Card>
          )}

          {/* Mapel yang belum dibuka */}
          {upcoming.map((e) => (
            <article
              key={e.registrationSubjectId}
              className="flex flex-wrap items-center gap-4 rounded-[20px] border border-line bg-surface px-5 py-[18px]"
            >
              <span className="flex size-12 flex-none items-center justify-center rounded-[14px] bg-brand-blue-soft text-[13px] font-semibold text-brand-blue-deep">
                {e.competitionSubject.subject.name.slice(0, 3).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-1">
                <span className="text-base font-bold">{e.competitionSubject.subject.name}</span>
                <span className="text-[13px] text-ink-muted">
                  {fmtWib(e.competitionSubject.windowStartAt)} · {e.competitionSubject.questionCount} soal · {e.competitionSubject.durationMinutes} menit
                </span>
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

          {/* Mapel tambahan yang sudah lunas */}
          <AddedSubjectList />

          {/* Komposisi soal */}
          <Card className="flex flex-col gap-3.5 rounded-[20px] sm:p-5">
            <h2 className="text-base font-bold">Komposisi soal tiap mapel</h2>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
              {questionComposition.map((c) => (
                <div key={c.range} className="flex flex-col gap-1 rounded-[14px] bg-canvas p-3.5">
                  <span className="text-xs font-semibold text-ink-muted">
                    {c.range} · {c.level}
                  </span>
                  <span className="text-lg font-semibold">{c.points} poin</span>
                </div>
              ))}
            </div>
            <p className="text-[13px] leading-relaxed text-ink-muted">
              Jawaban salah atau kosong bernilai 0. Jika nilai sama, peringkat
              ditentukan oleh waktu pengerjaan tercepat.
            </p>
          </Card>
        </section>

        <aside className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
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

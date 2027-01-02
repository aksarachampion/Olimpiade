import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { AksaEmote } from "@/components/brand/aksa-emote";
import { AksaReaction, type Reaction } from "@/components/brand/aksa-reaction";
import { AksaSteps } from "@/components/brand/aksa-steps";
import PaperConfetti from "@/components/reactbits/PaperConfetti";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink, Card, cx } from "@/components/ui/primitives";
import ShinyText from "@/components/reactbits/ShinyText";
import type { MedalCategory } from "@/lib/medal";
import { MEDAL_TONE } from "@/lib/medal-tone";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { listMyCertificates } from "@/server/modules/certificates/service";
import {
  listMyResults,
  type MyEventResults,
  type MyResultBoardRow,
  type MySubjectResult,
} from "@/server/modules/ranking/my-results";
import { pembahasanStatus, type PembahasanState } from "@/server/modules/pembahasan/service";
import { getIrtEventResult } from "@/server/modules/irt/results";
import { IrtResult } from "./irt-result";
import { PembahasanCard } from "./pembahasan-card";
import { SubjectTabs } from "./subject-tabs";

export const metadata: Metadata = { title: "Hasil & Sertifikat" };

const dateLabel = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(d);

const MEDAL_REACTION: Record<Exclude<MedalCategory, "PESERTA_AKTIF">, Reaction> = { GOLD: "nilaiAplus", SILVER: "nilaiA", BRONZE: "nilaiBplus" };

type MyCertificate = Awaited<ReturnType<typeof listMyCertificates>>[number];

export default async function HasilPage({ searchParams }: PageProps<"/hasil">) {
  await requireParticipant();
  const user = await getCurrentActor();
  if (!user) redirect("/login");
  const [events, certificates] = await Promise.all([listMyResults(user.id), listMyCertificates(user.id)]);

  const sp = await searchParams;
  const requested = Array.isArray(sp.event) ? sp.event[0] : sp.event;
  const current = events.find((e) => e.competitionId === requested) ?? events[0];

  if (!current || current.subjects.length === 0) {
    return (
      <>
        <PageHeader title="Hasil & Sertifikat" subtitle="Hasil ujian dan sertifikat per mata pelajaran" />
        <EmptyPanel
          icon="info"
          title="Belum ada hasil"
          body="Kamu belum terdaftar aktif di event mana pun. Hasil dan sertifikat akan tampil di sini setelah kamu mengikuti ujian dan panitia mengumumkan hasilnya."
          action={<ButtonLink href="/event" variant="blue">Lihat event</ButtonLink>}
        />
      </>
    );
  }

  // Null untuk event Bobot Soal: tampilannya tetap seperti sebelumnya.
  const irt = await getIrtEventResult(user.id, current.competitionId);
  const pembahasan = await pembahasanStatus(user.id, current.subjects.map((s) => s.competitionSubjectId));

  const subtitle = current.resultAnnounceAt
    ? `${current.event} · jadwal pengumuman ${dateLabel(current.resultAnnounceAt)}`
    : `${current.event} · hasil diumumkan oleh panitia`;

  return (
    <>
      <PageHeader title="Hasil & Sertifikat" subtitle={subtitle} />

      {events.length > 1 && (
        <nav aria-label="Pilih event" className="flex flex-wrap gap-2">
          {events.map((e) => {
            const selected = e.competitionId === current.competitionId;
            return (
              <Link
                key={e.competitionId}
                href={`/hasil?event=${e.competitionId}`}
                aria-current={selected ? "page" : undefined}
                className={cx(
                  "inline-flex min-h-10 items-center rounded-full px-4 text-[13px] font-semibold transition-colors",
                  selected
                    ? "bg-brand-navy text-white dark:bg-brand-blue"
                    : "border border-line bg-surface text-ink-muted hover:text-ink",
                )}
              >
                {e.event}
              </Link>
            );
          })}
        </nav>
      )}

      {irt && <IrtResult result={irt} />}

      {irt?.eventType !== "TRY_OUT" && <SubjectTabs
        key={current.competitionId}
        tabs={current.subjects.map((s) => ({
          id: s.competitionSubjectId,
          label: s.subject,
          content: s.published ? (
            <PublishedResult
              subject={s}
              pembahasan={pembahasan.get(s.competitionSubjectId) ?? null}
              certificates={certificates.filter(
                (c) => c.event === current.event && c.subject === s.subject && c.level === s.level,
              )}
            />
          ) : (
            <NotPublished subject={s} event={current} />
          ),
        }))}
      />}
    </>
  );
}

function EmptyPanel({
  icon,
  title,
  body,
  action,
}: {
  icon: "clock" | "info";
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center sm:px-7">
      {/* Ikon jam tetap untuk hasil yang belum diumumkan; kondisi kosong ditemani Aksa. */}
      {icon === "info" ? (
        <AksaEmote mood="ngantuk" sizes="220px" className="mt-10 w-[220px] max-w-full" />
      ) : (
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue">
          <Icon name={icon} size={26} />
        </span>
      )}
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="max-w-[460px] text-sm leading-relaxed text-ink-muted">{body}</p>
      {action}
    </section>
  );
}

function NotPublished({ subject, event }: { subject: MySubjectResult; event: MyEventResults }) {
  const schedule = event.resultAnnounceAt ? ` Jadwal pengumuman: ${dateLabel(event.resultAnnounceAt)}.` : "";
  return (
    <EmptyPanel
      icon="clock"
      title={`Hasil ${subject.subject} belum diumumkan`}
      body={`Hasil akan tampil di sini setelah diumumkan panitia. Kamu juga akan menerima notifikasi.${schedule}`}
    />
  );
}

function PublishedResult({
  subject,
  pembahasan,
  certificates,
}: {
  subject: MySubjectResult;
  pembahasan: { state: PembahasanState; registrationType: "VIP" | "FREE" } | null;
  certificates: MyCertificate[];
}) {
  const isFree = pembahasan?.registrationType === "FREE";
  const result = subject.published!;
  const me = result.me;
  const rows = result.meOutsideTop ? [...result.board, result.meOutsideTop] : result.board;

  return (
    <>
      {me ? (
        <div className="bg-hero-gradient relative flex flex-col justify-between gap-[18px] overflow-hidden rounded-3xl p-6 text-white sm:min-h-[272px] sm:p-7">
          <span aria-hidden="true" className="absolute -top-16 -right-10 size-56 rounded-full bg-white/12" />
          <Badge tone="lime" className="relative self-start font-semibold">
            <ShinyText text={me.medalLabel} color="#252943" shineColor="#7C8BFF" speed={2.4} />
          </Badge>
          <dl className="relative flex flex-wrap items-end gap-x-8 gap-y-4">
            <div className="flex flex-col">
              <dt className="text-[13px] font-semibold">Predikat</dt>
              <dd className="text-[32px] leading-tight font-semibold sm:text-[40px]">{me.predikat}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-[13px] font-semibold">Peringkat</dt>
              <dd className="tabular text-[32px] leading-tight font-semibold sm:text-[40px]">
                #{me.rank}
                {me.isTied && <span className="ml-1.5 text-base font-medium">(sama)</span>}
              </dd>
            </div>
          </dl>
          {me.medal !== "PESERTA_AKTIF" && <PaperConfetti colors={["#3A4EFB", "#33A4FA", "#E3FF3B", "#FFC94D", "#FFFFFF"]} count={140} finish="mixed" />}
          <p className="relative text-sm font-medium">
            {subject.subject} · {subject.level}
            {result.publishedAt ? ` · diumumkan ${dateLabel(result.publishedAt)}` : ""}
          </p>
          {me.medal !== "PESERTA_AKTIF" && (
            <AksaReaction mood={MEDAL_REACTION[me.medal]} className="relative w-36 self-center sm:absolute sm:right-6 sm:bottom-2 sm:w-40" />
          )}
        </div>
      ) : (
        <EmptyPanel
          icon="info"
          title={`Kamu tidak tercatat di hasil ${subject.subject}`}
          body="Hasil mapel ini sudah diumumkan, tetapi tidak ada hasil ujian atas namamu. Bila menurutmu ini keliru, hubungi panitia."
        />
      )}

      {me?.medal === "PESERTA_AKTIF" && <AksaSteps key={subject.subject} focus={subject.subject} />}

      <section className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <Leaderboard rows={rows} title={`Peringkat · ${subject.subject} ${subject.level}`} />

        <div className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
          {pembahasan && (
            <PembahasanCard competitionSubjectId={subject.competitionSubjectId} subject={`${subject.subject} · ${subject.level}`} state={pembahasan.state} registrationType={pembahasan.registrationType} />
          )}
          <Card className="flex flex-col gap-3.5">
            <h2 className="text-[17px] font-bold">Sertifikat saya</h2>
            {certificates.length === 0 ? (
              <p className="text-sm leading-relaxed text-ink-muted">
                {!me
                  ? "Tidak ada sertifikat untuk mapel ini."
                  : isFree
                    ? "E-Sertifikat & E-Piagam adalah benefit jalur VIP. Ikut lewat jalur VIP di event berikutnya untuk mendapatkannya."
                    : "Sertifikat mapel ini sedang disiapkan panitia."}
              </p>
            ) : (
              certificates.map((c) => {
                const winner = c.medal !== null && c.medal !== "PESERTA_AKTIF";
                return (
                  <div
                    key={c.id}
                    className={cx(
                      "flex items-center gap-3 rounded-2xl border p-3.5",
                      winner ? "border-brand-lime bg-brand-lime-soft" : "border-line",
                    )}
                  >
                    <span
                      className={cx(
                        "flex size-11 flex-none items-center justify-center rounded-xl",
                        winner ? "bg-brand-navy text-brand-lime" : "bg-brand-blue-soft text-brand-blue",
                      )}
                    >
                      <Icon name="medal" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-bold">{c.medalLabel}</span>
                      <span className="truncate text-xs text-ink-muted">
                        {c.status === "ISSUED" ? c.number : "Sedang diproses"}
                      </span>
                    </span>
                    {c.status === "ISSUED" && (
                      <a
                        href={`/api/sertifikat/${c.id}/pdf`}
                        download
                        aria-label={`Unduh sertifikat ${c.medalLabel} ${c.subject}`}
                        className={cx(
                          "flex size-11 flex-none items-center justify-center rounded-xl transition",
                          winner
                            ? "bg-brand-navy text-white hover:bg-[#1b1e33] dark:bg-brand-blue dark:hover:bg-brand-blue-deep"
                            : "border border-line text-ink hover:bg-canvas",
                        )}
                      >
                        <Icon name="download" />
                      </a>
                    )}
                  </div>
                );
              })
            )}
            <span className="text-xs leading-normal text-ink-muted">
              Nomor sertifikat dan kode QR dapat diverifikasi di halaman{" "}
              <Link href="/verifikasi-sertifikat" className="font-semibold text-brand-blue-deep hover:underline">
                Verifikasi Sertifikat
              </Link>
              . Semua sertifikat ada di{" "}
              <Link href="/sertifikat" className="font-semibold text-brand-blue-deep hover:underline">
                halaman Sertifikat
              </Link>
              .
            </span>
          </Card>

          <div className="flex flex-col gap-3 rounded-3xl bg-brand-lime p-6 text-brand-navy">
            <span className="text-xs font-semibold tracking-[0.6px]">TAWARAN UNTUKMU</span>
            <span className="text-xl leading-snug font-semibold">
              Abadikan prestasimu dengan merchandise Aksara Champion
            </span>
            <div className="flex flex-wrap gap-2.5">
              <ButtonLink href="/merchandise" variant="navy">
                Lihat merchandise
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function Leaderboard({ rows, title }: { rows: MyResultBoardRow[]; title: string }) {
  return (
    <Card className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold">{title}</h2>
        <Link href="/leaderboard" className="text-xs font-bold text-brand-blue-deep hover:underline">
          Leaderboard lengkap
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">Belum ada peserta pada hasil ini.</p>
      ) : (
        <ol className="flex flex-col gap-1" aria-label={title}>
          {rows.map((r, i) => (
            <li
              key={`${r.rank}-${i}`}
              aria-current={r.isMe ? "true" : undefined}
              className={cx(
                "flex items-center gap-3 rounded-2xl px-3 py-3",
                r.isMe ? "bg-brand-lime-soft" : "border-t border-line-soft first:border-t-0",
                r.isMe && i === rows.length - 1 && i >= 10 && "mt-2",
              )}
            >
              <span className="tabular w-12 flex-none text-center font-semibold">
                {r.rank}
                {r.isTied && <span className="sr-only"> (peringkat sama)</span>}
              </span>
              <span aria-hidden="true" className="flex size-12 flex-none items-center justify-center rounded-full bg-brand-blue-soft text-sm font-bold text-brand-blue-deep">
                {r.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("")}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-bold">
                  {r.name}
                  {r.isMe ? " (kamu)" : ""}
                </span>
                <span className="truncate text-xs text-ink-muted">{r.school}</span>
              </span>
              <span className={`flex-none rounded-full px-3 py-1 text-xs font-bold ${MEDAL_TONE[r.medal]}`}>
                {r.predikat}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

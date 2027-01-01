import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink, Card, cx } from "@/components/ui/primitives";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { AppError } from "@/server/lib/errors";
import { getPembahasan } from "@/server/modules/pembahasan/service";

export const metadata: Metadata = { title: "Pembahasan Soal" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pembahasan soal satu mapel: kunci jawaban, jawaban peserta, dan penjelasan tiap nomor. */
export default async function PembahasanPage({ params }: { params: Promise<{ csId: string }> }) {
  await requireParticipant();
  const user = await getCurrentActor();
  if (!user) redirect("/login");
  const { csId } = await params;
  if (!UUID.test(csId)) notFound();

  let data: Awaited<ReturnType<typeof getPembahasan>>;
  try {
    data = await getPembahasan(user.id, csId);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    const message = error instanceof AppError ? error.message : "Pembahasan belum bisa dibuka.";
    return (
      <>
        <PageHeader title="Pembahasan Soal" subtitle="Kunci jawaban dan penjelasan per mapel" />
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand-blue-soft text-brand-blue"><Icon name="lock" size={26} /></span>
          <p className="max-w-[460px] text-sm text-ink-muted">{message}</p>
          <ButtonLink href="/hasil" variant="blue">Kembali ke Hasil</ButtonLink>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title={`Pembahasan ${data.subject}`} subtitle={`${data.event} · ${data.level}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/hasil" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold hover:bg-canvas">
          <Icon name="chevronLeft" size={16} /> Hasil
        </Link>
        <Badge tone={data.via === "VIP" ? "lime" : "blue"}>{data.via === "VIP" ? "Benefit VIP" : "Dibuka dengan kunci"}</Badge>
      </div>

      <section aria-label="Ringkasan jawaban" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Jumlah soal", data.summary.total, "text-ink"],
          ["Benar", data.summary.correct, "text-success"],
          ["Salah", data.summary.wrong, "text-danger"],
          ["Kosong", data.summary.empty, "text-ink-muted"],
        ].map(([label, value, tone]) => (
          <Card key={label as string} className="flex flex-col gap-1 py-4">
            <span className="text-xs font-semibold text-ink-muted">{label}</span>
            <span className={cx("tabular text-2xl font-semibold", tone as string)}>{value}</span>
          </Card>
        ))}
      </section>

      <nav aria-label="Nomor soal" className="flex flex-wrap gap-1.5">
        {data.questions.map((q) => (
          <a
            key={q.number}
            href={`#soal-${q.number}`}
            className={cx(
              "tabular flex size-9 items-center justify-center rounded-lg text-xs font-bold",
              q.result === "CORRECT" ? "bg-success-soft text-success" : q.result === "WRONG" ? "bg-danger-soft text-danger" : "bg-canvas text-ink-muted",
            )}
          >
            {q.number}
          </a>
        ))}
      </nav>

      <ol className="flex flex-col gap-4">
        {data.questions.map((q) => (
          <li key={q.number} id={`soal-${q.number}`} className="scroll-mt-24">
            <Card className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold">Soal {q.number}</span>
                <span className="flex gap-1.5">
                  {q.annulled && <Badge tone="gray">Dianulir</Badge>}
                  <Badge tone={q.result === "CORRECT" ? "green" : q.result === "WRONG" ? "red" : "gray"}>
                    {q.result === "CORRECT" ? "Jawabanmu benar" : q.result === "WRONG" ? "Jawabanmu salah" : "Tidak dijawab"}
                  </Badge>
                </span>
              </div>
              {q.correctRate !== null && (
                <p className="self-start rounded-full bg-brand-blue-soft px-3 py-1.5 text-xs font-bold text-brand-blue-deep">Tingkat peserta benar: {q.correctRate}%</p>
              )}
              <p className="text-[15px] leading-relaxed whitespace-pre-line">{q.text}</p>
              {q.images.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  {q.images.map((src) => (
                    // eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route berotorisasi
                    <img key={src} src={src} alt={`Gambar soal ${q.number}`} loading="lazy" className="max-h-72 max-w-full rounded-xl border border-line object-contain" />
                  ))}
                </div>
              )}
              <ul className="flex flex-col gap-2">
                {q.options.map((o) => (
                  <li
                    key={o.label}
                    className={cx(
                      "flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm",
                      o.isCorrect ? "border-success bg-success-soft" : o.isMine ? "border-danger bg-danger-soft" : "border-line",
                    )}
                  >
                    <span className={cx("grid size-7 flex-none place-items-center rounded-lg text-xs font-bold", o.isCorrect ? "bg-success text-white" : o.isMine ? "bg-danger text-white" : "bg-canvas")}>{o.label}</span>
                    <span className="flex min-w-0 flex-1 flex-col gap-2">
                      <span className="whitespace-pre-line">{o.text}</span>
                      {o.image && (
                        // eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route berotorisasi
                        <img src={o.image} alt={`Gambar opsi ${o.label}`} loading="lazy" className="max-h-40 max-w-full rounded-lg object-contain" />
                      )}
                    </span>
                    <span className="flex-none text-xs font-semibold">
                      {o.isCorrect && <span className="text-success">Kunci</span>}
                      {o.isMine && !o.isCorrect && <span className="text-danger">Jawabanmu</span>}
                      {o.isMine && o.isCorrect && <span className="text-success"> · Jawabanmu</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="rounded-2xl bg-brand-blue-soft/60 p-4">
                <span className="text-xs font-bold tracking-wide text-brand-blue-deep uppercase">Pembahasan</span>
                <p className="mt-1 text-sm leading-relaxed whitespace-pre-line">{q.explanation?.trim() || "Belum ada pembahasan tertulis untuk soal ini."}</p>
              </div>
            </Card>
          </li>
        ))}
      </ol>
    </>
  );
}

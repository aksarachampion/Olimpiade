import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink, Card, Note } from "@/components/ui/primitives";
import { db } from "@/server/db";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { listAnnouncementsForUser } from "@/server/modules/announcements/service";
import { GENERAL_EVENT_LABEL, audienceOf, formatAnnouncementDate, parseBody } from "../format";

type Props = { params: Promise<{ slug: string }> };

/**
 * Hanya pengumuman yang boleh dilihat peserta ini (umum + sesuai jenjang/event).
 * Pengumuman untuk audiens lain dianggap tidak ditemukan.
 */
const loadVisible = cache(async (userId: string) => listAnnouncementsForUser(userId));

function AnnouncementUnavailable() {
  return (
    <>
      <PageHeader title="Pengumuman" />
      <Card as="section" className="flex max-w-xl flex-col items-start gap-4 sm:p-8" aria-labelledby="pengumuman-tidak-tersedia">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue-deep">
          <Icon name="info" size={22} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 id="pengumuman-tidak-tersedia" className="text-xl font-semibold tracking-tight">
            Pengumuman sudah tidak tersedia
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Pengumuman ini sudah dihapus atau ditarik oleh panitia. Lihat daftar pengumuman untuk informasi terbaru.
          </p>
        </div>
        <ButtonLink href="/pengumuman" variant="outline">
          <Icon name="chevronLeft" size={18} />
          Semua pengumuman
        </ButtonLink>
      </Card>
    </>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireParticipant();
  const user = await getCurrentActor();
  if (!user) redirect("/login");
  const { slug } = await params;
  const a = (await loadVisible(user.id)).find((x) => x.slug === slug);
  return { title: a ? a.title : "Pengumuman" };
}

export default async function PengumumanDetailPage({ params }: Props) {
  await requireParticipant();
  const user = await getCurrentActor();
  if (!user) redirect("/login");
  const { slug } = await params;
  const visible = await loadVisible(user.id);
  const a = visible.find((x) => x.slug === slug);
  // Pengumuman dihapus/diarsipkan/bukan untuk peserta ini (mis. dibuka dari notifikasi lama):
  // tampilkan keadaan ramah dengan tautan kembali, bukan halaman 404.
  if (!a) return <AnnouncementUnavailable />;

  const event = a.competitionId
    ? ((await db.competition.findUnique({ where: { id: a.competitionId }, select: { name: true } }))?.name ?? GENERAL_EVENT_LABEL)
    : GENERAL_EVENT_LABEL;
  const audience = audienceOf(a.audience);
  const blocks = parseBody(a.body);

  // Terkait: event sama lebih dulu, lalu yang terbaru (daftar sudah urut terbaru).
  const related = visible
    .filter((x) => x.slug !== a.slug)
    .map((x, i) => ({ x, i, score: x.competitionId && x.competitionId === a.competitionId ? 1 : 0 }))
    .sort((p, q) => q.score - p.score || p.i - q.i)
    .slice(0, 3)
    .map((p) => p.x);

  return (
    <>
      <PageHeader title="Pengumuman" subtitle={event} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card as="article" className="flex flex-col gap-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            {a.pinned && (
              <Badge tone="navy">
                <Icon name="flag" size={12} />
                Disematkan
              </Badge>
            )}
            <Badge tone={audience.tone}>{audience.label}</Badge>
          </div>
          <h2 className="text-2xl leading-tight font-semibold tracking-tight sm:text-[30px]">
            {a.title}
          </h2>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted">
            <div className="flex items-center gap-1.5">
              <dt>
                <Icon name="clock" size={16} />
                <span className="sr-only">Tanggal terbit</span>
              </dt>
              <dd>
                {a.publishedAt ? (
                  <time dateTime={a.publishedAt.toISOString()}>{formatAnnouncementDate(a.publishedAt)}</time>
                ) : (
                  "-"
                )}
              </dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt>
                <Icon name="calendar" size={16} />
                <span className="sr-only">Event</span>
              </dt>
              <dd>{event}</dd>
            </div>
          </dl>

          <div className="h-px bg-line-soft" />

          {/* Isi teks biasa/markdown ringan; tidak pernah dirender sebagai HTML mentah. */}
          <div className="flex max-w-[68ch] flex-col gap-4 text-[15px] leading-relaxed text-ink">
            {blocks.map((b, i) =>
              b.kind === "h" ? (
                <h3 key={i} className="text-lg font-semibold tracking-tight">
                  {b.text}
                </h3>
              ) : b.kind === "ul" ? (
                <ul key={i} className="flex flex-col gap-2.5 rounded-2xl bg-canvas p-4 sm:p-5">
                  {b.items.map((pt, j) => (
                    <li key={j} className="flex gap-3 text-sm leading-relaxed">
                      <span className="mt-0.5 flex size-5 flex-none items-center justify-center rounded-full bg-brand-lime text-brand-navy">
                        <Icon name="check" size={12} strokeWidth={3} />
                      </span>
                      {pt}
                    </li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="whitespace-pre-line">
                  {b.text}
                </p>
              ),
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <ButtonLink href="/pengumuman" variant="outline">
              <Icon name="chevronLeft" size={18} />
              Semua pengumuman
            </ButtonLink>
          </div>
        </Card>

        <aside aria-labelledby={related.length > 0 ? "pengumuman-terkait" : undefined} className="flex flex-col gap-4">
          {related.length > 0 && (
            <>
              <h2 id="pengumuman-terkait" className="px-1 text-lg font-semibold tracking-tight">
                Pengumuman lainnya
              </h2>
              <ul className="flex flex-col gap-3">
                {related.map((r) => {
                  const tone = audienceOf(r.audience);
                  return (
                    <li key={r.slug}>
                      <Link
                        href={`/pengumuman/${r.slug}`}
                        className="group flex flex-col gap-2 rounded-3xl bg-surface p-5 shadow-[0_1px_2px_rgba(37,41,67,0.04),0_8px_24px_rgba(37,41,67,0.04)] transition hover:shadow-[0_2px_4px_rgba(37,41,67,0.06),0_16px_36px_rgba(37,41,67,0.08)]"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={tone.tone}>{tone.label}</Badge>
                          <span className="text-xs text-ink-muted">{formatAnnouncementDate(r.publishedAt)}</span>
                        </div>
                        <span className="text-sm leading-snug font-semibold group-hover:text-brand-blue-deep">
                          {r.title}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <Note>
            Ada pertanyaan tentang pengumuman ini? Hubungi panitia melalui kontak
            bantuan di buku panduan peserta.
          </Note>
        </aside>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink } from "@/components/ui/primitives";
import { db } from "@/server/db";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { listAnnouncementsForUser } from "@/server/modules/announcements/service";
import { AnnouncementBrowser, type AnnouncementListItem } from "./announcement-browser";
import { GENERAL_EVENT_LABEL, audienceOf, formatAnnouncementDate, summarize } from "./format";

export const metadata: Metadata = { title: "Pengumuman" };

export default async function PengumumanPage() {
  await requireParticipant();
  const user = await getCurrentActor();
  if (!user) redirect("/login");
  const rows = await listAnnouncementsForUser(user.id);

  const competitionIds = [...new Set(rows.map((a) => a.competitionId).filter((id): id is string => !!id))];
  const competitions = competitionIds.length
    ? await db.competition.findMany({ where: { id: { in: competitionIds } }, select: { id: true, name: true } })
    : [];
  const eventName = new Map(competitions.map((c) => [c.id, c.name]));

  // Pengumuman disematkan terbaru jadi sorotan; sisanya di daftar.
  const featured = rows.find((a) => a.pinned);
  const items: AnnouncementListItem[] = rows
    .filter((a) => a !== featured)
    .map((a) => ({
      slug: a.slug,
      title: a.title,
      summary: summarize(a.body),
      event: (a.competitionId && eventName.get(a.competitionId)) || GENERAL_EVENT_LABEL,
      audience: audienceOf(a.audience).label,
      audienceTone: audienceOf(a.audience).tone,
      pinned: a.pinned,
      dateLabel: formatAnnouncementDate(a.publishedAt),
    }));

  return (
    <>
      <PageHeader
        title="Pengumuman"
        subtitle="Informasi resmi dari panitia untuk event yang kamu ikuti."
      />

      {rows.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue">
            <Icon name="info" size={26} />
          </span>
          <h2 className="text-lg font-bold">Belum ada pengumuman</h2>
          <p className="max-w-sm text-sm leading-relaxed text-ink-muted">
            Pengumuman resmi dari panitia akan tampil di sini. Kamu juga akan menerima notifikasi saat ada pengumuman baru.
          </p>
        </section>
      ) : (
        <>
          {featured && (
            <section aria-labelledby="pengumuman-utama">
              <article className="relative overflow-hidden rounded-[28px] bg-brand-navy p-6 text-white sm:p-8">
                <span
                  aria-hidden="true"
                  className="absolute -top-16 -right-16 size-56 rounded-full bg-brand-lime opacity-[0.16]"
                />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-24 right-24 size-48 rounded-full bg-brand-blue opacity-30"
                />
                <div className="relative flex flex-col gap-4 lg:max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="lime">
                      <Icon name="flag" size={12} />
                      Disematkan
                    </Badge>
                    <span className="text-xs text-brand-mist">
                      {formatAnnouncementDate(featured.publishedAt)} ·{" "}
                      {(featured.competitionId && eventName.get(featured.competitionId)) || GENERAL_EVENT_LABEL}
                    </span>
                  </div>
                  <h2
                    id="pengumuman-utama"
                    className="text-2xl leading-tight font-semibold tracking-tight sm:text-[28px]"
                  >
                    {featured.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-brand-mist sm:text-[15px]">
                    {summarize(featured.body, 320)}
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <ButtonLink href={`/pengumuman/${featured.slug}`} variant="lime">
                      Baca selengkapnya
                      <Icon name="arrowRight" size={18} />
                    </ButtonLink>
                  </div>
                </div>
              </article>
            </section>
          )}

          {items.length > 0 && <AnnouncementBrowser items={items} />}
        </>
      )}
    </>
  );
}

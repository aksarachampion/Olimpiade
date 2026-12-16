import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/primitives";
import { requireStaff } from "@/server/auth/session";
import { MEDAL_CATEGORIES, MEDAL_INFO } from "@/lib/medal";
import { getMedalDistribution } from "@/server/modules/ranking/service";
import { listIssuedCertificatesForAdmin } from "@/server/modules/certificates/service";

export const metadata: Metadata = { title: "Distribusi Medal" };

const dateLabel = (d: Date | null) => (d ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(d) : "-");

/** Pantauan distribusi medal dan sertifikat. Read-only: medal tidak bisa diubah manual dari sini. */
export default async function MedalDistributionPage() {
  await requireStaff();
  const [distribution, certificates] = await Promise.all([getMedalDistribution(), listIssuedCertificatesForAdmin(200)]);

  return (
    <>
      <PageHeader title="Distribusi Medal" subtitle="Jumlah medal per mata pelajaran dari hasil ranking yang sudah dipublikasikan" showBack={false} />

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-canvas text-xs text-ink-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Event</th>
              <th className="px-4 py-3 font-semibold">Mapel</th>
              <th className="px-4 py-3 font-semibold">Jenjang</th>
              <th className="px-4 py-3 font-semibold">Peserta</th>
              {MEDAL_CATEGORIES.map((m) => <th key={m} className="px-4 py-3 font-semibold">{MEDAL_INFO[m].label}</th>)}
              <th className="px-4 py-3 font-semibold">Versi</th>
            </tr>
          </thead>
          <tbody>
            {distribution.map((row) => (
              <tr key={row.runId} className="border-t border-line">
                <td className="px-4 py-3">{row.event}</td>
                <td className="px-4 py-3 font-semibold">{row.subject}</td>
                <td className="px-4 py-3 text-ink-muted">{row.level}</td>
                <td className="px-4 py-3 tabular">{row.participants}</td>
                {MEDAL_CATEGORIES.map((m) => <td key={m} className="px-4 py-3 tabular">{row.counts[m]}</td>)}
                <td className="px-4 py-3 text-ink-muted">v{row.version} · {dateLabel(row.publishedAt)}</td>
              </tr>
            ))}
            {distribution.length === 0 && (
              <tr><td colSpan={5 + MEDAL_CATEGORIES.length} className="px-4 py-8 text-center text-ink-muted">Belum ada ranking yang dipublikasikan.</td></tr>
            )}
          </tbody>
        </table>
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Sertifikat terbit</h2>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-canvas text-xs text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Nomor</th>
                <th className="px-4 py-3 font-semibold">Nama</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Event & mapel</th>
                <th className="px-4 py-3 font-semibold">Predikat</th>
                <th className="px-4 py-3 font-semibold">Nilai</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Unduhan</th>
              </tr>
            </thead>
            <tbody>
              {certificates.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="px-4 py-3 tabular">{c.number}</td>
                  <td className="px-4 py-3">{c.recipientName}<span className="block text-xs text-ink-muted">{c.schoolName}</span></td>
                  <td className="px-4 py-3 text-ink-muted">{c.email}</td>
                  <td className="px-4 py-3">{c.event}<span className="block text-xs text-ink-muted">{c.subject}</span></td>
                  <td className="px-4 py-3">{c.predikat}</td>
                  <td className="px-4 py-3 font-bold">{c.nilai}</td>
                  <td className="px-4 py-3">{c.status}</td>
                  <td className="px-4 py-3 tabular">{c.downloadCount}</td>
                </tr>
              ))}
              {certificates.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-ink-muted">Belum ada sertifikat terbit.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      </section>
    </>
  );
}

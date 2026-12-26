import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PublicShell } from "@/components/rewards/public-shell";
import { Badge, Card } from "@/components/ui/primitives";
import { listPublishedWinners } from "@/server/modules/rewards/service";

// Tidak diindeks mesin pencari: memuat nama peserta yang banyak di antaranya masih anak-anak.
export const metadata: Metadata = {
  title: "Pemenang Resmi",
  description: "Pengumuman resmi pemenang Big Reward dan Main Reward Aksara Champion.",
  robots: { index: false, follow: false },
};

/** Halaman publik: hanya pemenang berstatus PUBLISHED. */
export default async function PemenangPage() {
  await connection(); // selalu baca status terbaru, jangan dirender saat build
  const winners = await listPublishedWinners();
  return (
    <PublicShell>
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] sm:text-[34px]">Pemenang Resmi</h1>
        <p className="text-sm text-ink-muted">Juara yang sudah dikonfirmasi panitia Aksara Champion.</p>
      </div>
      {winners.length === 0 ? (
        <Card className="px-6 py-12 text-center text-sm text-ink-muted">
          Belum ada pemenang yang diumumkan. Peserta bisa melihat peringkat lengkap setelah <Link href="/login" className="font-semibold text-brand-blue-deep underline">masuk</Link>.
        </Card>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {winners.map((w) => (
            <li key={w.id}>
              <Link href={`/pemenang/${w.id}`} className="flex h-full flex-col gap-3 rounded-[28px] bg-surface p-4 shadow-sm transition hover:-translate-y-0.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- poster dirender dinamis, tidak boleh di-cache pengoptimal gambar */}
                <img src={`/pemenang/${w.id}/poster?v=${w.version}`} alt={`Poster pemenang ${w.winnerName}`} width={1080} height={1350} loading="lazy" className="h-auto w-full rounded-2xl" />
                <span className="flex flex-col gap-1">
                  <Badge tone="lime" className="self-start">{w.kind === "BIG" ? "Big Reward" : "Main Reward"}</Badge>
                  <b className="text-lg">{w.winnerName}</b>
                  <span className="text-sm text-ink-muted">{w.prizeName} · {w.eventName}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PublicShell>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Mascot } from "@/components/brand/mascot";
import { PageHeader } from "@/components/layout/page-header";
import { Card, cx } from "@/components/ui/primitives";
import { formatScore } from "@/lib/tryout";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { db } from "@/server/db";
import { tryoutLeaderboard } from "@/server/modules/tryout/ranking";
import { AutoSubmitForm } from "../auto-submit-form";

export const metadata: Metadata = { title: "Leaderboard Try Out" };

const selectClass = "h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal";
const same = (a: string, b: string) => a.toLocaleLowerCase("id") === b.toLocaleLowerCase("id");
/** Pilihan filter unik; kampus/jurusan diketik bebas, jadi beda huruf besar-kecil dianggap sama. */
const choices = (values: string[]) =>
  [...new Map(values.map((v) => [v.toLocaleLowerCase("id"), v])).values()].sort((a, b) => a.localeCompare(b, "id"));

export default async function TryoutLeaderboardPage({ searchParams }: PageProps<"/leaderboard/tryout">) {
  await requireParticipant();
  const actor = await getCurrentActor();
  const events = await db.competition.findMany({
    where: { eventType: "TRY_OUT", tryoutRankingRuns: { some: { status: "PUBLISHED" } } },
    orderBy: { eventStartAt: "desc" },
    select: { id: true, name: true },
  });
  const sp = await searchParams;
  const pick = (key: string) => {
    const value = sp[key];
    return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 150) ?? "";
  };
  const requested = pick("event");
  const current = events.find((e) => e.id === requested) ?? events[0];
  const all = current ? await tryoutLeaderboard(current.id, actor?.id) : [];
  const q = pick("q");
  const universities = choices(all.map((r) => r.university));
  const majors = choices(all.map((r) => r.major));
  const university = universities.find((u) => same(u, pick("kampus"))) ?? "";
  const major = majors.find((m) => same(m, pick("jurusan"))) ?? "";
  const needle = q.toLocaleLowerCase("id");
  // Penyaringan hanya menyembunyikan baris; nomor peringkat tetap peringkat keseluruhan.
  const rows = all.filter(
    (r) =>
      (!needle || `${r.name} ${r.school}`.toLocaleLowerCase("id").includes(needle)) &&
      (!university || same(r.university, university)) &&
      (!major || same(r.major, major)),
  );
  const narrowed = Boolean(q || university || major);

  return (
    <>
      <PageHeader title="Leaderboard Try Out" subtitle={current?.name ?? "Belum ada hasil Try Out yang dipublikasikan"} />
      {events.length > 1 && (
        <nav aria-label="Pilih Try Out" className="flex flex-wrap gap-2">
          {events.map((e) => (
            <Link key={e.id} href={`/leaderboard/tryout?event=${e.id}`} aria-current={e.id === current?.id ? "page" : undefined} className={cx("inline-flex min-h-10 items-center rounded-full px-4 text-[13px] font-semibold", e.id === current?.id ? "bg-brand-navy text-white dark:bg-brand-blue" : "border border-line bg-surface text-ink-muted")}>
              {e.name}
            </Link>
          ))}
        </nav>
      )}
      {current && (
        <Card className="flex items-center gap-4 p-4 sm:p-4">
          <Mascot pose="juara" sizes="144px" className="w-20 flex-none sm:w-28" />
          <p className="text-sm leading-relaxed">
            <strong className="block text-base">Siapa juaranya?</strong>
            Peringkat dihitung dari rata-rata skor tujuh subtes.
          </p>
        </Card>
      )}

      {current && (
        <AutoSubmitForm key={`${current.id}|${q}|${university}|${major}`} action="/leaderboard/tryout" className="grid gap-3 rounded-3xl border border-line bg-surface p-5 sm:grid-cols-2 xl:grid-cols-3">
          <input type="hidden" name="event" value={current.id} />
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Universitas/Kampus
            <select name="kampus" defaultValue={university} className={selectClass}>
              <option value="">Semua kampus</option>
              {universities.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Jurusan
            <select name="jurusan" defaultValue={major} className={selectClass}>
              <option value="">Semua jurusan</option>
              {majors.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Cari nama / sekolah
            <span className="flex gap-2">
              <input name="q" defaultValue={q} maxLength={100} placeholder="Nama peserta atau sekolah" className={selectClass} />
              <button type="submit" className="h-11 shrink-0 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white">Cari</button>
            </span>
          </label>
          {narrowed && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted sm:col-span-2 xl:col-span-3">
              <span>{rows.length} dari {all.length} peserta · nomor peringkat tetap peringkat keseluruhan</span>
              <Link href={`/leaderboard/tryout?event=${current.id}`} className="rounded-xl border border-line px-4 py-2 font-bold text-ink">Reset</Link>
            </div>
          )}
        </AutoSubmitForm>
      )}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs text-ink-muted">
            <tr>{["Peringkat", "Nama lengkap", "Sekolah", "Universitas/Kampus", "Jurusan", "Rata-rata"].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={cx("border-t border-line-soft", r.isMe && "bg-brand-lime-soft")}>
                <td className="tabular py-2.5 pr-3 font-semibold">{r.rank}{r.isTied && <span className="sr-only"> (sama)</span>}</td>
                <td className="pr-3 font-semibold">{r.name}{r.isMe ? " (kamu)" : ""}</td>
                <td className="pr-3">{r.school}</td>
                <td className="pr-3">{r.university}</td>
                <td className="pr-3">{r.major}</td>
                <td className="tabular font-semibold">{formatScore(r.score)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-ink-muted">{narrowed ? "Tidak ada peserta yang cocok dengan filter." : "Belum ada data."}</td></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}

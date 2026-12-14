import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge, Card } from "@/components/ui/primitives";
import { MEDAL_CATEGORIES, MEDAL_INFO } from "@/lib/medal";
import { MEDAL_TONE } from "@/lib/medal-tone";
import { db } from "@/server/db";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { leaderboardSchema, listPublicLeaderboard } from "@/server/modules/ranking/service";

export const metadata: Metadata = { title: "Leaderboard" };

const LEVELS = [
  { code: "SD", label: "SD/MI" },
  { code: "SMP", label: "SMP/MTs" },
  { code: "SMA", label: "SMA/MA/SMK" },
  { code: "UNIVERSITAS", label: "Perguruan Tinggi" },
] as const;

const levelLabel = (code: string, fallback: string) => LEVELS.find((l) => l.code === code)?.label ?? fallback;

/** Leaderboard publik: hanya hasil terpublikasi, tanpa skor/nilai numerik. Filter dikerjakan di server. */
export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  await requireParticipant();
  const actor = await getCurrentActor();
  const sp = await searchParams;
  const pick = (key: string) => {
    const value = sp[key];
    const first = Array.isArray(value) ? value[0] : value;
    return first && first.trim() ? first.trim() : undefined;
  };
  const parsed = leaderboardSchema.safeParse({
    eventId: pick("event"),
    level: pick("jenjang"),
    subjectId: pick("mapel"),
    medal: pick("medal"),
    q: pick("q"),
    page: pick("halaman"),
  });
  const filters = parsed.success ? parsed.data : leaderboardSchema.parse({});

  const [events, subjects, board] = await Promise.all([
    db.competition.findMany({ where: { status: "PUBLISHED" }, select: { id: true, name: true }, orderBy: { registrationOpenAt: "desc" }, take: 50 }),
    // Nama mapel berulang per jenjang, jadi label menyertakan jenjang.
    db.subject.findMany({
      where: { isActive: true },
      select: { id: true, name: true, educationLevel: { select: { code: true, name: true } } },
      orderBy: [{ educationLevel: { sortOrder: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    listPublicLeaderboard(filters, actor?.id),
  ]);

  const queryFor = (overrides: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const base: Record<string, string | number | undefined> = {
      event: filters.eventId,
      jenjang: filters.level,
      mapel: filters.subjectId,
      medal: filters.medal,
      q: filters.q,
      halaman: filters.page,
      ...overrides,
    };
    for (const [key, value] of Object.entries(base)) if (value !== undefined && value !== "") params.set(key, String(value));
    const text = params.toString();
    return text ? `/leaderboard?${text}` : "/leaderboard";
  };

  const showPodium = !!filters.subjectId && filters.page === 1 && board.rows.length > 0;
  const podium = showPodium ? board.rows.slice(0, 3) : [];
  const pages = Math.max(1, Math.ceil(board.total / board.pageSize));

  return (
    <>
      <PageHeader title="Leaderboard" subtitle="Predikat dan nilai peserta per event dan mata pelajaran" />

      <form method="get" action="/leaderboard" className="grid gap-3 rounded-3xl border border-line bg-surface p-5 sm:grid-cols-2 xl:grid-cols-5">
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Event
          <select name="event" defaultValue={filters.eventId ?? ""} className="h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal">
            <option value="">Semua event</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Jenjang
          <select name="jenjang" defaultValue={filters.level ?? ""} className="h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal">
            <option value="">Semua jenjang</option>
            {LEVELS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Mata pelajaran
          <select name="mapel" defaultValue={filters.subjectId ?? ""} className="h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal">
            <option value="">Semua mapel</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name} · {levelLabel(s.educationLevel.code, s.educationLevel.name)}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Kategori medal
          <select name="medal" defaultValue={filters.medal ?? ""} className="h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal">
            <option value="">Semua medal</option>
            {MEDAL_CATEGORIES.map((m) => <option key={m} value={m}>{MEDAL_INFO[m].label}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Cari nama / sekolah
          <input name="q" defaultValue={filters.q ?? ""} maxLength={100} placeholder="Nama peserta" className="h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal" />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 xl:col-span-5">
          <button type="submit" className="min-h-11 rounded-xl bg-brand-blue px-5 text-sm font-bold text-white">Terapkan filter</button>
          <Link href="/leaderboard" className="min-h-11 rounded-xl border border-line px-5 py-2.5 text-sm font-bold">Reset</Link>
        </div>
      </form>

      {podium.length > 0 && (
        <section aria-label="Podium" className="grid gap-4 md:grid-cols-3">
          {podium.map((row, index) => (
            <Card key={`${row.rank}-${row.name}-${index}`} className={index === 0 ? "border-2 border-brand-lime shadow-md" : ""}>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-ink-muted">Peringkat {row.rank}{row.isTied ? " (sama)" : ""}</span>
                <span className="text-lg font-bold">{row.name}</span>
                <span className="text-sm text-ink-muted">{row.school}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${MEDAL_TONE[row.medal]}`}>{row.predikat}</span>
                  <Badge tone="blue">Nilai {row.nilai}</Badge>
                </span>
              </div>
            </Card>
          ))}
        </section>
      )}

      {board.rows.length === 0 ? (
        // Di luar tabel: tabel min-w-[720px] membuat teks kosong terpotong di layar HP.
        <Card className="px-4 py-8 text-center text-sm text-ink-muted">Belum ada hasil terpublikasi untuk filter ini.</Card>
      ) : (
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-canvas text-xs text-ink-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Peringkat</th>
              <th className="px-4 py-3 font-semibold">Nama lengkap</th>
              <th className="px-4 py-3 font-semibold">Asal sekolah/universitas</th>
              <th className="px-4 py-3 font-semibold">Mapel</th>
              <th className="px-4 py-3 font-semibold">Predikat</th>
              <th className="px-4 py-3 font-semibold">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row, index) => (
              <tr key={`${row.rank}-${row.name}-${index}`} className={row.isMe ? "bg-brand-blue-tint font-semibold" : "border-t border-line"}>
                <td className="px-4 py-3 tabular">{row.rank}{row.isTied ? " (sama)" : ""}</td>
                <td className="px-4 py-3">{row.name}{row.isMe ? " (kamu)" : ""}</td>
                <td className="px-4 py-3 text-ink-muted">{row.school}</td>
                <td className="px-4 py-3">{row.subject}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${MEDAL_TONE[row.medal]}`}>{row.predikat}</span></td>
                <td className="px-4 py-3 font-bold">{row.nilai}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      )}

      {pages > 1 && (
        <nav aria-label="Halaman" className="flex items-center justify-between gap-3 text-sm">
          {filters.page > 1 ? <Link href={queryFor({ halaman: filters.page - 1 })} className="font-bold text-brand-blue-deep">Sebelumnya</Link> : <span />}
          <span className="text-ink-muted">Halaman {filters.page} dari {pages}</span>
          {filters.page < pages ? <Link href={queryFor({ halaman: filters.page + 1 })} className="font-bold text-brand-blue-deep">Berikutnya</Link> : <span />}
        </nav>
      )}
    </>
  );
}


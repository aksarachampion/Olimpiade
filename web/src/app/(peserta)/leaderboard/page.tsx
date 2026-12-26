import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge, Card } from "@/components/ui/primitives";
import { MEDAL_CATEGORIES, MEDAL_INFO } from "@/lib/medal";
import { MEDAL_TONE } from "@/lib/medal-tone";
import { db } from "@/server/db";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { leaderboardSchema, listPublicLeaderboard } from "@/server/modules/ranking/service";
import { getLoyaltyLeaderboard } from "@/server/modules/loyalty/leaderboard";
import { currentPrizeMonth, prizeMonthLabel } from "@/lib/leaderboard-prize";
import { getSetting } from "@/server/lib/settings";
import { getRewardCards, listRewardProgress, type RewardCardData } from "@/server/modules/rewards/board";
import { AutoSubmitForm } from "./auto-submit-form";
import { PrizeCard } from "./prize-card";
import { RewardCards, RewardOverview } from "./reward-section";
import { VictoryCard } from "./victory-card";

export const metadata: Metadata = { title: "Leaderboard" };

const LEVELS = [
  { code: "SD", label: "SD/MI" },
  { code: "SMP", label: "SMP/MTs" },
  { code: "SMA", label: "SMA/MA/SMK" },
  { code: "UNIVERSITAS", label: "Perguruan Tinggi" },
] as const;

const levelLabel = (code: string, fallback: string) => LEVELS.find((l) => l.code === code)?.label ?? fallback;
const levelOrder = (code: string) => {
  const index = LEVELS.findIndex((l) => l.code === code);
  return index === -1 ? LEVELS.length : index;
};

const dateFormat = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

const selectClass = "h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm font-normal";

type Option = { eventId: string; eventName: string; eventOrder: number; level: string; levelName: string; subjectId: string; subjectName: string };

const winnerSelect = { select: { name: true, profile: { select: { fullName: true, schoolName: true } } } } as const;

/** Hadiah utama aktif (semua event bila eventId kosong); mapel yang sedang dibuka tampil lebih dulu. */
async function listSubjectPrizes(eventId?: string, subjectId?: string) {
  const prizes = await db.leaderboardPrize.findMany({
    where: { kind: "SUBJECT", status: "ACTIVE", ...(eventId ? { OR: [{ competitionId: eventId }, { competitionId: null }] } : {}) },
    orderBy: [{ tier: "asc" }, { minimumParticipants: "desc" }],
    include: { winnerUser: winnerSelect, subject: { select: { name: true, educationLevel: { select: { code: true, name: true } } } } },
  });
  return subjectId ? prizes.sort((a, b) => Number(b.subjectId === subjectId) - Number(a.subjectId === subjectId)) : prizes;
}

/** Hadiah loyalti bulan berjalan + juara terakhir dari bulan sebelumnya. */
async function listLoyaltyPrizes() {
  const month = currentPrizeMonth();
  const [current, lastWinner] = await Promise.all([
    db.leaderboardPrize.findFirst({ where: { kind: "LOYALTY", status: "ACTIVE", periodMonth: month }, include: { winnerUser: winnerSelect } }),
    db.leaderboardPrize.findFirst({
      where: { kind: "LOYALTY", status: "ACTIVE", periodMonth: { lt: month }, winnerUserId: { not: null } },
      orderBy: { periodMonth: "desc" },
      include: { winnerUser: winnerSelect },
    }),
  ]);
  return [current, lastWinner].filter((prize) => prize !== null);
}

/**
 * Catatan syarat hadiah di bawah leaderboard. Bila Big/Main Reward aktif, angkanya ikut pengaturan hadiah;
 * jika tidak, memakai angka di Pengaturan.
 */
async function PrizeNotes({ rewards }: { rewards: Pick<RewardCardData, "key" | "kind" | "prizeName" | "levelLabel" | "minimumParticipants" | "minimumWins">[] }) {
  if (rewards.length > 0) {
    return (
      <aside aria-label="Catatan hadiah" className="flex flex-col gap-1 text-xs text-ink-muted">
        {rewards.map((r) => (
          <p key={r.key}>
            {r.kind === "BIG"
              ? `****${r.prizeName}: peserta VIP yang meraih Juara 1 pada mata pelajaran dengan minimal ${r.minimumParticipants.toLocaleString("id-ID")} peserta (VIP + Gratis).`
              : `***${r.prizeName} (${r.levelLabel}): peserta VIP yang meraih Juara 1 pada minimal ${r.minimumWins} mata pelajaran berbeda, masing-masing minimal ${r.minimumParticipants.toLocaleString("id-ID")} peserta (VIP + Gratis).`}
          </p>
        ))}
      </aside>
    );
  }
  const [single, multi] = await Promise.all([
    getSetting("leaderboard.note_champion_participants"),
    getSetting("leaderboard.note_multi_champion_participants"),
  ]);
  if (single <= 0 && multi <= 0) return null;
  return (
    <aside aria-label="Catatan hadiah" className="flex flex-col gap-1 text-xs text-ink-muted">
      {single > 0 && <p>****Peserta VIP yang meraih Juara 1 pada mata pelajaran dengan jumlah peserta lebih dari {single.toLocaleString("id-ID")} peserta.</p>}
      {multi > 0 && <p>***Peserta VIP yang meraih Juara 1 pada minimal 5 mata pelajaran berbeda dengan jumlah peserta lebih dari {multi.toLocaleString("id-ID")} peserta.</p>}
    </aside>
  );
}

function SubjectPrizes({ prizes }: { prizes: Awaited<ReturnType<typeof listSubjectPrizes>> }) {
  if (prizes.length === 0) return null;
  return (
    <section aria-label="Hadiah utama" className="grid gap-3 md:grid-cols-3">
      {prizes.map((prize) => (
        <PrizeCard
          key={prize.id}
          prize={prize}
          label={`Hadiah Utama ${prize.tier}${prize.subject ? ` · ${prize.subject.name} ${levelLabel(prize.subject.educationLevel.code, prize.subject.educationLevel.name)}` : ""}`}
          note={`Untuk juara 1 mapel · target ${prize.minimumParticipants} peserta VIP`}
        />
      ))}
    </section>
  );
}

/**
 * Leaderboard: hanya hasil terpublikasi, per event dan mapel (peringkat hanya bermakna per mapel).
 * Pilihan filter diambil dari ranking yang sudah terbit, bukan dari seluruh data master.
 */
export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  await requireParticipant();
  const actor = await getCurrentActor();
  const sp = await searchParams;
  const pick = (key: string) => {
    const value = sp[key];
    const first = Array.isArray(value) ? value[0] : value;
    return first && first.trim() ? first.trim() : undefined;
  };
  if (pick("mode") === "poin") {
    const level = LEVELS.find((item) => item.code === pick("jenjang"))?.code ?? LEVELS[0].code;
    const [prizeTitle, targetPoints] = await Promise.all([
      getSetting("leaderboard.grand_prize_title"),
      getSetting("leaderboard.grand_prize_target_points"),
    ]);
    const [board, prizeCandidates, loyaltyPrizes] = await Promise.all([
      getLoyaltyLeaderboard(actor?.id ?? "", 10, level, targetPoints),
      getLoyaltyLeaderboard(actor?.id ?? "", 10, undefined, targetPoints),
      listLoyaltyPrizes(),
    ]);
    const levelName = LEVELS.find((item) => item.code === level)?.label ?? level;
    return (
      <>
        <PageHeader title="Leaderboard" subtitle="Peringkat, predikat, dan nilai peserta" />
        <nav aria-label="Jenis leaderboard" className="flex flex-wrap gap-2">
          <Link href="/leaderboard" className="rounded-full border border-line px-4 py-2 text-sm font-bold text-ink-muted">Hasil ujian</Link>
          <Link href={`/leaderboard?mode=poin&jenjang=${level}`} aria-current="page" className="rounded-full bg-brand-blue px-4 py-2 text-sm font-bold text-white">Poin loyalti</Link>
        </nav>
        <nav aria-label="Pilih jenjang" className="flex flex-wrap gap-2">
          {LEVELS.map((item) => (
            <Link key={item.code} href={`/leaderboard?mode=poin&jenjang=${item.code}`} aria-current={item.code === level ? "page" : undefined}
              className={`rounded-full border px-4 py-2 text-sm font-semibold ${item.code === level ? "border-brand-blue bg-brand-blue-soft text-brand-blue-deep" : "border-line text-ink-muted"}`}>
              {item.label}
            </Link>
          ))}
        </nav>
        {loyaltyPrizes.length > 0 && (
          <section aria-label="Hadiah poin loyalti" className="grid gap-3 md:grid-cols-2">
            {loyaltyPrizes.map((prize) => (
              <PrizeCard key={prize.id} prize={prize} label={`Hadiah poin loyalti · ${prizeMonthLabel(prize.periodMonth ?? "")}`} note={prize.winnerUser ? undefined : "Untuk juara 1 poin loyalti bulan ini"} />
            ))}
          </section>
        )}
        {loyaltyPrizes.length === 0 && targetPoints > 0 && (
          <Card className="flex flex-col gap-2 border-brand-lime">
            <h2 className="font-bold">{prizeTitle || "Hadiah utama"}</h2>
            <p className="text-sm text-ink-muted">{targetPoints > 0 ? `Target: ${targetPoints} poin` : "Target poin hadiah utama belum diatur."}</p>
            {prizeCandidates.qualifiers.length === 0
              ? <p className="text-sm font-semibold">Belum ada peserta yang menjadi pemenang hadiah utama.</p>
              : <ul className="flex flex-col gap-1 text-sm">{prizeCandidates.qualifiers.map((row) => <li key={`${row.rank}-${row.name}`}>Peringkat {row.rank}: <b>{row.name}</b> · {row.points} poin</li>)}</ul>}
          </Card>
        )}
        <section aria-labelledby="loyalty-ranking-title" className="flex flex-col gap-3">
          <h2 id="loyalty-ranking-title" className="text-lg font-bold">Peringkat poin · {levelName}</h2>
          {board.totalRanked === 0
            ? <Card className="px-4 py-8 text-center text-sm text-ink-muted">Belum ada saldo poin positif pada jenjang ini.</Card>
            : <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="bg-canvas text-xs text-ink-muted"><tr><th className="px-4 py-3">Peringkat</th><th className="px-4 py-3">Nama</th><th className="px-4 py-3">Poin</th></tr></thead>
                <tbody>{board.top.map((row) => <tr key={`${row.rank}-${row.name}`} className={row.isMe ? "bg-brand-blue-tint font-semibold" : "border-t border-line"}>
                  <td className="px-4 py-3">{row.rank}</td><td className="px-4 py-3">{row.name}{row.isMe ? " (kamu)" : ""}</td><td className="px-4 py-3 font-bold">{row.points}</td>
                </tr>)}</tbody>
              </table>
            </Card>}
          {board.me && !board.meInTop && <p className="text-sm text-ink-muted">Peringkat kamu: {board.me.rank} · {board.me.points} poin.</p>}
        </section>
      </>
    );
  }
  const parsed = leaderboardSchema.safeParse({
    eventId: pick("event"),
    level: pick("jenjang"),
    subjectId: pick("mapel"),
    medal: pick("medal"),
    q: pick("q"),
    page: pick("halaman"),
  });
  const requested = parsed.success ? parsed.data : leaderboardSchema.parse({});

  const [publishedRuns, mine] = await Promise.all([
    db.rankingRun.findMany({
      where: { status: "PUBLISHED" },
      select: {
        competitionSubject: {
          select: {
            competition: { select: { id: true, name: true, eventStartAt: true } },
            subject: { select: { id: true, name: true, sortOrder: true, educationLevel: { select: { code: true, name: true } } } },
          },
        },
      },
    }),
    actor
      ? db.rankingResult.findFirst({
          where: { userId: actor.id, rankingRun: { status: "PUBLISHED" } },
          orderBy: { rankingRun: { publishedAt: "desc" } },
          select: { rankingRun: { select: { competitionSubject: { select: { competitionId: true, subjectId: true } } } } },
        })
      : null,
  ]);

  // Belum ada ranking terbit sama sekali: tampilkan kapan hasil diumumkan, bukan filter kosong.
  if (publishedRuns.length === 0) {
    const [next, prizes, progress] = await Promise.all([
      db.competition.findFirst({
        where: { status: "PUBLISHED", resultAnnounceAt: { gte: new Date() } },
        orderBy: { resultAnnounceAt: "asc" },
        select: { name: true, resultAnnounceAt: true },
      }),
      listSubjectPrizes(),
      listRewardProgress(),
    ]);
    const noteRewards = [...new Map(progress.flatMap((e) => e.rewards).map((r) => [r.id, { ...r, key: r.id, prizeName: r.name, levelLabel: r.levelLabel ?? "" }])).values()];
    return (
      <>
        <PageHeader title="Leaderboard" subtitle="Peringkat, predikat, dan nilai peserta per mata pelajaran" />
        <nav aria-label="Jenis leaderboard" className="flex flex-wrap gap-2">
          <Link href="/leaderboard" aria-current="page" className="rounded-full bg-brand-blue px-4 py-2 text-sm font-bold text-white">Hasil ujian</Link>
          <Link href="/leaderboard?mode=poin" className="rounded-full border border-line px-4 py-2 text-sm font-bold text-ink-muted">Poin loyalti</Link>
        </nav>
        <SubjectPrizes prizes={prizes} />
        <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <span className="text-lg font-bold">Leaderboard belum dibuka</span>
          <p className="max-w-md text-sm text-ink-muted">
            {next?.resultAnnounceAt
              ? <>Hasil {next.name} diumumkan <b className="text-ink">{dateFormat.format(next.resultAnnounceAt)}</b>. Peringkat tiap mata pelajaran muncul di sini setelah panitia mempublikasikannya.</>
              : <>Peringkat tiap mata pelajaran muncul di sini setelah panitia mempublikasikan hasil ujian.</>}
          </p>
          <Link href="/hasil" className="mt-2 rounded-xl border border-line px-5 py-2.5 text-sm font-bold">Lihat Hasil Ujian saya</Link>
        </Card>
        <RewardOverview events={progress} open />
        <PrizeNotes rewards={noteRewards} />
      </>
    );
  }

  // Opsi unik per event × mapel dari run yang terbit.
  const optionMap = new Map<string, Option>();
  for (const run of publishedRuns) {
    const { competition, subject } = run.competitionSubject;
    optionMap.set(`${competition.id}:${subject.id}`, {
      eventId: competition.id,
      eventName: competition.name,
      eventOrder: competition.eventStartAt?.getTime() ?? 0,
      level: subject.educationLevel.code,
      levelName: subject.educationLevel.name,
      subjectId: subject.id,
      subjectName: subject.name,
    });
  }
  const options = [...optionMap.values()].sort(
    (a, b) => b.eventOrder - a.eventOrder || levelOrder(a.level) - levelOrder(b.level) || a.subjectName.localeCompare(b.subjectName, "id"),
  );
  const events = [...new Map(options.map((o) => [o.eventId, { id: o.eventId, name: o.eventName }])).values()];

  // Pilihan default: event & mapel milik peserta (jika ada hasil), lalu event terbaru.
  const myEventId = mine?.rankingRun.competitionSubject.competitionId;
  const mySubjectId = mine?.rankingRun.competitionSubject.subjectId;
  const eventId = events.some((e) => e.id === requested.eventId)
    ? requested.eventId!
    : events.some((e) => e.id === myEventId) ? myEventId! : events[0].id;
  const inEvent = options.filter((o) => o.eventId === eventId);
  const levels = [...new Map(inEvent.map((o) => [o.level, { code: o.level, label: levelLabel(o.level, o.levelName) }])).values()];
  const level = levels.some((l) => l.code === requested.level) ? requested.level : undefined;
  const subjects = inEvent.filter((o) => !level || o.level === level);
  const subjectId = subjects.some((s) => s.subjectId === requested.subjectId)
    ? requested.subjectId!
    : subjects.some((s) => s.subjectId === mySubjectId) ? mySubjectId! : subjects[0].subjectId;
  const showLevelInSubject = !level && levels.length > 1;

  const filters = { ...requested, eventId, level, subjectId };
  const board = await listPublicLeaderboard(filters, actor?.id);
  const [allConfigs, activePrizes, rewardCards, rewardProgress] = await Promise.all([
    db.leaderboardConfig.findMany({
      where: { status: "PUBLISHED", OR: [{ competitionId: eventId }, { competitionId: null }] },
      orderBy: { publishedAt: "desc" },
      select: { id: true, name: true, description: true, rankingMode: true, participantCategory: true, columns: true, rankOrder: true, minLoyaltyPoints: true, minScorePoints: true, competitionId: true, subjectId: true, educationLevel: { select: { code: true } } },
    }),
    listSubjectPrizes(eventId, subjectId),
    getRewardCards(eventId, subjectId, actor?.id),
    listRewardProgress(),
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

  // Leaderboard per mapel tampil otomatis dari ranking yang dipublikasikan. Konfigurasi admin bersifat opsional:
  // hanya yang cocok dengan mapel/jenjang terpilih yang dipakai, dan yang paling spesifik menentukan kolom.
  const selectedLevel = options.find((o) => o.eventId === eventId && o.subjectId === subjectId)?.level;
  const specificity = (c: (typeof allConfigs)[number]) => (c.subjectId ? 4 : 0) + (c.educationLevel ? 2 : 0) + (c.competitionId ? 1 : 0);
  const publishedConfigs = allConfigs
    .filter((c) => (!c.subjectId || c.subjectId === subjectId) && (!c.educationLevel || c.educationLevel.code === selectedLevel))
    .sort((a, b) => specificity(b) - specificity(a));
  const narrowed = !!filters.medal || !!filters.q;
  const showPodium = !narrowed && filters.page === 1 && board.rows.length > 0;
  const podium = showPodium ? board.rows.slice(0, 3) : [];
  const pages = Math.max(1, Math.ceil(board.total / board.pageSize));
  const visibleColumns = (publishedConfigs[0]?.columns as string[] | undefined) ?? ["NAME", "SCHOOL", "SCORE_POINTS"];

  return (
    <>
      <PageHeader title="Leaderboard" subtitle="Peringkat, predikat, dan nilai peserta per mata pelajaran" />
      <nav aria-label="Jenis leaderboard" className="flex flex-wrap gap-2">
        <Link href="/leaderboard" aria-current="page" className="rounded-full bg-brand-blue px-4 py-2 text-sm font-bold text-white">Hasil ujian</Link>
        <Link href="/leaderboard?mode=poin" className="rounded-full border border-line px-4 py-2 text-sm font-bold text-ink-muted">Poin loyalti</Link>
      </nav>

      <AutoSubmitForm className="grid gap-3 rounded-3xl border border-line bg-surface p-5 sm:grid-cols-2 xl:grid-cols-5">
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Event
          <select name="event" defaultValue={eventId} className={selectClass}>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Jenjang
          <select name="jenjang" defaultValue={level ?? ""} className={selectClass}>
            <option value="">Semua jenjang</option>
            {levels.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Mata pelajaran
          <select name="mapel" defaultValue={subjectId} className={selectClass}>
            {subjects.map((s) => (
              <option key={s.subjectId} value={s.subjectId}>
                {s.subjectName}{showLevelInSubject ? ` · ${levelLabel(s.level, s.levelName)}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Kategori medal
          <select name="medal" defaultValue={filters.medal ?? ""} className={selectClass}>
            <option value="">Semua medal</option>
            {MEDAL_CATEGORIES.map((m) => <option key={m} value={m}>{MEDAL_INFO[m].label}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">Cari nama / sekolah
          <span className="flex gap-2">
            <input name="q" defaultValue={filters.q ?? ""} maxLength={100} placeholder="Nama peserta atau sekolah" className={selectClass} />
            <button type="submit" className="h-11 shrink-0 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white">Cari</button>
          </span>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted sm:col-span-2 xl:col-span-5">
          <span>{board.total} peserta{narrowed ? " sesuai filter" : ""} · pilihan langsung diterapkan</span>
          {(filters.level || filters.medal || filters.q || requested.eventId || requested.subjectId) && (
            <Link href="/leaderboard" className="rounded-xl border border-line px-4 py-2 font-bold text-ink">Reset</Link>
          )}
        </div>
      </AutoSubmitForm>

      {publishedConfigs.length > 0 && (
        <section aria-label="Konfigurasi leaderboard" className="grid gap-3 md:grid-cols-2">
          {publishedConfigs.map((config) => (
            <Card key={config.id} className="flex flex-col gap-1">
              <b>{config.name}</b>
              {config.description && <p className="text-sm text-ink-muted">{config.description}</p>}
              <span className="text-xs text-ink-muted">{config.rankingMode === "SCORE" ? "Ranking poin skor" : "Ranking poin loyalti"} · {config.participantCategory === "VIP" ? "Peserta VIP" : config.participantCategory === "FREE" ? "Peserta Gratis" : "Semua peserta"}</span>
            </Card>
          ))}
        </section>
      )}

      <RewardCards cards={rewardCards} />
      <SubjectPrizes prizes={activePrizes} />

      {podium.length > 0 && (
        <section aria-label="Podium" className="grid gap-4 md:grid-cols-3">
          {podium.map((row, index) => (
            <Card key={`${row.rank}-${row.name}-${index}`} className={`${row.rank === 1 ? "border-2 border-brand-lime shadow-md md:order-2" : row.rank === 2 ? "md:order-1" : "md:order-3"} ${row.rank === 1 && podium.length === 1 ? "md:col-start-2" : ""}`}>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-ink-muted">Peringkat {row.rank}{row.isTied ? " (sama)" : ""}</span>
                <span className="text-lg font-bold">{row.name}{row.isMe ? " (kamu)" : ""}</span>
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

      {board.mine && (() => {
        const mine = board.mine;
        return (
          <section aria-label="Kartu pencapaian" className="grid md:grid-cols-[300px_1fr]">
            <VictoryCard victory={{ name: mine.name, school: mine.school, subject: mine.subject, medalLabel: mine.medalLabel, rank: mine.rank }} />
          </section>
        );
      })()}

      {board.rows.length === 0 ? (
        // Di luar tabel: tabel min-w-[720px] membuat teks kosong terpotong di layar HP.
        <Card className="px-4 py-8 text-center text-sm text-ink-muted">Tidak ada peserta yang cocok dengan filter ini.</Card>
      ) : (
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-canvas text-xs text-ink-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Peringkat</th>
              {visibleColumns.includes("NAME") && <th className="px-4 py-3 font-semibold">Nama lengkap</th>}
              {visibleColumns.includes("SCHOOL") && <th className="px-4 py-3 font-semibold">Asal sekolah/universitas</th>}
              {visibleColumns.includes("GENDER") && <th className="px-4 py-3 font-semibold">Gender</th>}
              {visibleColumns.includes("LOYALTY_POINTS") && <th className="px-4 py-3 font-semibold">Poin loyalti</th>}
              {visibleColumns.includes("SCORE_POINTS") && <th className="px-4 py-3 font-semibold">Poin skor</th>}
              {(visibleColumns.includes("VIP_STATUS") || visibleColumns.includes("FREE_STATUS")) && <th className="px-4 py-3 font-semibold">Status</th>}
              <th className="px-4 py-3 font-semibold">Mapel</th>
              <th className="px-4 py-3 font-semibold">Predikat</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row, index) => (
              <tr key={`${row.rank}-${row.name}-${index}`} className={row.isMe ? "bg-brand-blue-tint font-semibold" : "border-t border-line"}>
                <td className="px-4 py-3 tabular">{row.rank}{row.isTied ? " (sama)" : ""}</td>
                {visibleColumns.includes("NAME") && <td className="px-4 py-3">{row.name}{row.isMe ? " (kamu)" : ""}</td>}
                {visibleColumns.includes("SCHOOL") && <td className="px-4 py-3 text-ink-muted">{row.school}</td>}
                {visibleColumns.includes("GENDER") && <td className="px-4 py-3">{row.gender === "MALE" ? "Laki-laki" : row.gender === "FEMALE" ? "Perempuan" : "-"}</td>}
                {visibleColumns.includes("LOYALTY_POINTS") && <td className="px-4 py-3 font-bold">{row.loyaltyPoints}</td>}
                {visibleColumns.includes("SCORE_POINTS") && <td className="px-4 py-3 font-bold">{row.nilai}</td>}
                {(visibleColumns.includes("VIP_STATUS") || visibleColumns.includes("FREE_STATUS")) && <td className="px-4 py-3">{visibleColumns.includes(row.registrationType === "VIP" ? "VIP_STATUS" : "FREE_STATUS") ? (row.registrationType === "VIP" ? "VIP" : "Gratis") : "-"}</td>}
                <td className="px-4 py-3">{row.subject}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${MEDAL_TONE[row.medal]}`}>{row.predikat}</span></td>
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
      <RewardOverview events={rewardProgress} />
      <PrizeNotes rewards={rewardCards} />
    </>
  );
}

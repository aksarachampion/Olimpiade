"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, ConfirmDialog, Segmented, SidePanel, StatusPill, fmtDate, useToast } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { rewardLevelLabel, type RewardKind } from "@/lib/reward";
import { PrizeSettings } from "./prize-settings";
import { WinnerForm, type WinnerTarget } from "./winner-form";
import { STATUS_LABEL, type Candidate, type RewardData, type Winner } from "./types";

type Tab = RewardKind | "PRIZES";
const n = (value: number) => value.toLocaleString("id-ID");
const PILL = { DRAFT: "DRAFT", PUBLISHED: "ACTIVE", REVERTED: "INACTIVE" } as const;
const ACTION_LABEL: Record<string, string> = {
  CONFIRM: "Juara dikonfirmasi (draft)",
  CONFIRM_PUBLISH: "Juara dikonfirmasi & dipublikasikan",
  REPLACE: "Pemenang draft diganti",
  PUBLISH: "Dipublikasikan",
  REPUBLISH: "Dipublikasikan ulang",
  REVERT: "Dikembalikan ke Draft",
  EDIT: "Data pemenang diubah",
};

/** Satu baris daftar: kandidat yang layak dan/atau pemenang tersimpan di kursi yang sama. */
type Row = { key: string; candidate: Candidate | null; winner: Winner | null; seat: Winner | null };

function buildRows(data: RewardData, kind: RewardKind): Row[] {
  const seats = new Map(data.winners.map((w) => [w.slotKey, w]));
  const rows: Row[] = data.candidates.filter((c) => c.kind === kind).map((candidate) => {
    const seat = seats.get(candidate.slotKey) ?? null;
    return { key: `${candidate.slotKey}|${candidate.userId}`, candidate, seat, winner: seat?.userId === candidate.userId ? seat : null };
  });
  // Pemenang tersimpan yang tidak lagi layak tetap ditampilkan agar admin bisa memeriksanya.
  const shown = new Set(rows.map((r) => r.key));
  for (const w of data.winners) {
    const key = `${w.slotKey}|${w.userId}`;
    if (w.kind === kind && !shown.has(key)) rows.push({ key, candidate: null, winner: w, seat: w });
  }
  return rows;
}

export function RewardManager() {
  const toast = useToast();
  const [data, setData] = useState<RewardData | null>(null);
  const [failed, setFailed] = useState("");
  const [levels, setLevels] = useState<Array<{ id: string; code: string }>>([]);
  const [competitions, setCompetitions] = useState<Array<{ id: string; name: string }>>([]);
  const [tab, setTab] = useState<Tab>("BIG");
  const [target, setTarget] = useState<WinnerTarget | null>(null);
  const [reverting, setReverting] = useState<Winner | null>(null);
  const [publishing, setPublishing] = useState<Winner | null>(null);
  const [historyOf, setHistoryOf] = useState<Winner | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rewards, events, master] = await Promise.all([
        adminFetch<RewardData>("/api/admin/rewards"),
        adminFetch<{ competitions: Array<{ id: string; name: string }> }>("/api/admin/competitions"),
        adminFetch<{ levels: Array<{ id: string; code: string }> }>("/api/admin/master/subjects"),
      ]);
      setData(rewards);
      setCompetitions(events.competitions);
      setLevels(master.levels);
      setFailed("");
    } catch (error) {
      setFailed(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data saat panel dibuka
    void load();
  }, [load]);

  const act = async (body: Record<string, unknown>, message: string) => {
    setBusy(true);
    try {
      await adminFetch("/api/admin/rewards", "PATCH", body);
      toast(message, "success");
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
      await load();
    }
  };

  const rowCard = ({ key, candidate, winner, seat }: Row) => {
    const info = candidate ?? winner!;
    const big = info.kind === "BIG";
    const subjects = candidate
      ? candidate.wins.map((w) => ({ name: w.subjectName, text: `${n(w.counts.total)} peserta (VIP ${n(w.counts.vip)} + Gratis ${n(w.counts.free)})` }))
      : winner!.wins.map((w) => ({ name: w.subjectName, text: `${n(w.participants)} peserta saat dikonfirmasi` }));
    const other = seat && !winner ? seat : null;
    return (
      <article key={key} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <b className="text-lg">{winner?.displayName ?? candidate!.name}</b>
            <span className="text-sm text-ink-muted">{winner?.displaySchool ?? candidate!.school}</span>
            <span className="text-sm font-semibold text-brand-blue-deep">{info.prizeName}</span>
          </div>
          <span className="flex flex-wrap gap-2">
            <StatusPill status={candidate ? "ACTIVE" : "REJECTED"} label={candidate ? "Memenuhi syarat" : "Tidak lagi memenuhi syarat"} />
            <StatusPill status={winner ? PILL[winner.status] : "DRAFT"} label={winner ? STATUS_LABEL[winner.status] : "Belum dikonfirmasi"} />
          </span>
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-muted">Jenjang</dt><dd className="font-semibold">{rewardLevelLabel(info.levelCode, info.levelName)}</dd>
          <dt className="text-ink-muted">Event</dt><dd className="font-semibold">{info.eventName}</dd>
          {big ? (
            <><dt className="text-ink-muted">Peringkat</dt><dd className="font-semibold">{candidate ? "1" : "Bukan lagi peringkat 1 yang layak"}</dd></>
          ) : (
            <><dt className="text-ink-muted">Kemenangan valid</dt><dd className="font-semibold">{subjects.length} mapel</dd></>
          )}
          <dt className="text-ink-muted">Mata pelajaran</dt>
          <dd><ul className="flex flex-col gap-1">{subjects.map((s) => <li key={s.name}><b>{s.name}</b> <span className="text-ink-muted">· {s.text}</span></li>)}</ul></dd>
        </dl>
        {other && <p className="rounded-2xl bg-canvas p-3 text-sm">{big ? "Leaderboard" : "Jenjang"} ini sudah punya pemenang ({STATUS_LABEL[other.status].toLowerCase()}): <b>{other.displayName}</b>.</p>}
        {winner && !candidate && <p className="rounded-2xl bg-warning-soft p-3 text-sm text-warning-ink">Ranking, status VIP, jumlah peserta, atau pengaturan hadiah berubah setelah dikonfirmasi. {winner.status === "PUBLISHED" ? "Pengumuman masih tayang; kembalikan ke Draft bila memang salah." : "Tidak bisa dipublikasikan sebelum memenuhi syarat lagi."}</p>}
        <div className="flex flex-wrap gap-2">
          {candidate && !seat && <AdminButton icon="eye" disabled={busy} onClick={() => setTarget({ mode: "confirm", candidate, existing: null })}>Preview Poster</AdminButton>}
          {candidate && !seat && <AdminButton variant="primary" icon="check" disabled={busy} onClick={() => setTarget({ mode: "confirm", candidate, existing: null })}>Konfirmasi Juara</AdminButton>}
          {candidate && other && other.status !== "PUBLISHED" && <AdminButton disabled={busy} onClick={() => setTarget({ mode: "confirm", candidate, existing: other })}>Ganti Pemenang</AdminButton>}
          {winner && <AdminButton icon="eye" disabled={busy} onClick={() => setTarget({ mode: "edit", winner })}>Preview Poster</AdminButton>}
          {winner && winner.status !== "PUBLISHED" && (
            <>
              <AdminButton icon="edit" disabled={busy} onClick={() => setTarget({ mode: "edit", winner })}>Edit Data Pemenang</AdminButton>
              <AdminButton variant="primary" icon="send" disabled={busy || !candidate} onClick={() => setPublishing(winner)}>Publikasikan</AdminButton>
            </>
          )}
          {winner?.status === "PUBLISHED" && (
            <>
              <Link href={`/pemenang/${winner.id}`} target="_blank" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-medium">Buka halaman publik</Link>
              <AdminButton disabled={busy} onClick={() => setReverting(winner)}>Kembalikan ke Draft</AdminButton>
            </>
          )}
          {winner && <AdminButton variant="ghost" icon="clock" onClick={() => setHistoryOf(winner)}>Riwayat ({winner.histories.length})</AdminButton>}
        </div>
      </article>
    );
  };

  const rows = data ? { BIG: buildRows(data, "BIG"), MAIN: buildRows(data, "MAIN") } : { BIG: [], MAIN: [] };
  return (
    <>
      <PageHeader title="Big & Main Reward" subtitle="Atur hadiah sekali, kandidat dihitung otomatis, admin yang menetapkan juara" showBack={false} />
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminStat label="Kandidat Big Reward" value={data?.candidates.filter((c) => c.kind === "BIG").length ?? 0} icon="medal" />
        <AdminStat label="Kandidat Main Reward" value={data?.candidates.filter((c) => c.kind === "MAIN").length ?? 0} icon="star" />
        <AdminStat label="Pemenang tayang" value={data?.winners.filter((w) => w.status === "PUBLISHED").length ?? 0} icon="check" />
      </div>
      <Segmented id="hadiah" label="Bagian" value={tab} onChange={setTab} options={[
        { value: "BIG", label: "Kandidat Big Reward", count: rows.BIG.length },
        { value: "MAIN", label: "Kandidat Main Reward", count: rows.MAIN.length },
        { value: "PRIZES", label: "Pengaturan Hadiah" },
      ]} />
      {failed && <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-danger-soft p-4 text-sm text-danger">{failed}<AdminButton icon="refresh" onClick={() => void load()}>Coba lagi</AdminButton></p>}
      {!data && !failed && <p className="text-sm text-ink-muted">Memuat…</p>}
      {data && tab === "PRIZES" && <PrizeSettings prizes={data.prizes} levels={levels} competitions={competitions} onChanged={load} />}
      {data && tab !== "PRIZES" && (
        <section className="flex flex-col gap-3" aria-label={tab === "BIG" ? "Kandidat Big Reward" : "Kandidat Main Reward"}>
          <p className="text-sm text-ink-muted">{tab === "BIG"
            ? "Peserta VIP peringkat 1 di mapel yang mencapai target. Satu juara per leaderboard."
            : "Peserta VIP yang jumlah juara 1-nya memenuhi syarat. Satu juara per jenjang di setiap event."} Kandidat muncul setelah ranking mapel dipublikasikan.</p>
          {rows[tab].length === 0
            ? <p className="rounded-3xl bg-canvas px-4 py-10 text-center text-sm text-ink-muted">{data.prizes.some((p) => p.kind === tab && p.status === "ACTIVE") ? "Belum ada peserta yang memenuhi syarat." : "Belum ada hadiah aktif. Isi dulu di tab Pengaturan Hadiah."}</p>
            : rows[tab].map(rowCard)}
        </section>
      )}

      <SidePanel open={!!target} onClose={() => setTarget(null)} wide title={target?.mode === "confirm" ? "Konfirmasi Juara" : "Data Pemenang & Poster"} subtitle={target ? (target.mode === "confirm" ? target.candidate.prizeName : target.winner.prizeName) : undefined}>
        {target && <WinnerForm target={target} onDone={() => { setTarget(null); void load(); }} />}
      </SidePanel>
      <SidePanel open={!!historyOf} onClose={() => setHistoryOf(null)} title="Riwayat perubahan" subtitle={historyOf?.displayName}>
        <ol className="flex flex-col gap-3">
          {historyOf?.histories.map((h) => {
            const { before, after } = h.detail;
            const changes = before ? ([["displayName", "Nama"], ["displaySchool", "Sekolah"], ["achievement", "Pencapaian"], ["prizeName", "Hadiah"]] as const).filter(([k]) => before[k] !== after[k]) : [];
            return (
              <li key={h.id} className="flex flex-col gap-1 rounded-2xl border border-line p-4 text-sm">
                <b>{ACTION_LABEL[h.action] ?? h.action}</b>
                <span className="text-ink-muted">{h.actor.name} · {fmtDate(h.createdAt, true)}</span>
                <span>Status: {h.fromStatus ? STATUS_LABEL[h.fromStatus] : "Belum ada"} → <b>{STATUS_LABEL[h.toStatus]}</b></span>
                {changes.map(([k, label]) => <span key={k}>{label}: {before![k] || "(bawaan)"} → <b>{after[k] || "(bawaan)"}</b></span>)}
                {h.reason && <span>Alasan: {h.reason}</span>}
              </li>
            );
          })}
        </ol>
      </SidePanel>
      <ConfirmDialog open={!!publishing} onClose={() => setPublishing(null)} title={`Publikasikan ${publishing?.displayName ?? ""}?`} text="Poster, nama pemenang, dan leaderboard mapelnya bisa dilihat semua orang tanpa login." confirmLabel="Publikasikan"
        onConfirm={() => { if (publishing) void act({ action: "publish", id: publishing.id }, "Pemenang dipublikasikan."); }} />
      <ConfirmDialog open={!!reverting} onClose={() => setReverting(null)} danger requireReason title={`Kembalikan ${reverting?.displayName ?? ""} ke Draft?`} text="Poster dan nama pemenang langsung hilang dari publik. Data dan riwayatnya tetap tersimpan." confirmLabel="Kembalikan ke Draft"
        onConfirm={(reason) => { if (reverting) void act({ action: "revert", id: reverting.id, reason }, "Dikembalikan ke Draft."); }} />
    </>
  );
}

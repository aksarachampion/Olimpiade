"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, ConfirmDialog, DataTable, SidePanel, StatusPill, TextArea, TextInput, useToast, type Column } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { currentPrizeMonth, prizeMonthLabel } from "@/lib/leaderboard-prize";
import { WinnerPanel } from "./winner-panel";

type Option = { id: string; name: string; code?: string };
type Leaderboard = {
  id: string;
  name: string;
  description: string | null;
  status: "DRAFT" | "PUBLISHED" | "SUPERSEDED" | "INACTIVE";
  rankingMode: "SCORE" | "LOYALTY";
  participantCategory: "ALL" | "VIP" | "FREE";
  competitionId: string | null;
  educationLevelId: string | null;
  subjectId: string | null;
  columns: string[];
  columnOrder: string[];
  rankOrder: "ASC" | "DESC";
  minLoyaltyPoints: number;
  minScorePoints: number;
};
type Prize = {
  id: string;
  kind: "SUBJECT" | "LOYALTY";
  periodMonth: string | null;
  competition: { name: string } | null;
  educationLevel: { name: string } | null;
  subject: { name: string } | null;
  name: string;
  description: string | null;
  imageKey: string | null;
  tier: number;
  minimumParticipants: number;
  status: "ACTIVE" | "INACTIVE";
  competitionId: string | null;
  educationLevelId: string | null;
  subjectId: string | null;
  counts: { total: number; vip: number; free: number };
  eligible: boolean;
  statusLabel: string;
  winnerUserId: string | null;
  winnerUser: { id: string; name: string; profile: { fullName: string; schoolName: string; gender: "MALE" | "FEMALE" | null } | null } | null;
};
type Draft = {
  id?: string;
  name: string;
  description: string;
  rankingMode: "SCORE" | "LOYALTY";
  participantCategory: "ALL" | "VIP" | "FREE";
  competitionId: string;
  educationLevelId: string;
  subjectId: string;
  columns: string[];
  rankOrder: "ASC" | "DESC";
  minLoyaltyPoints: number;
  minScorePoints: number;
};

const COLUMN_OPTIONS = [
  ["NAME", "Nama Lengkap"],
  ["SCHOOL", "Asal Sekolah/Instansi"],
  ["GENDER", "Gender"],
  ["LOYALTY_POINTS", "Poin Loyalti"],
  ["SCORE_POINTS", "Poin Skor"],
  ["VIP_STATUS", "Status VIP"],
  ["FREE_STATUS", "Status Gratis"],
] as const;

const emptyDraft = (): Draft => ({
  name: "", description: "", rankingMode: "SCORE", participantCategory: "ALL",
  competitionId: "", educationLevelId: "", subjectId: "", columns: ["NAME", "SCHOOL", "SCORE_POINTS"],
  rankOrder: "DESC", minLoyaltyPoints: 0, minScorePoints: 0,
});

export function LeaderboardManager() {
  const toast = useToast();
  const [leaderboards, setLeaderboards] = useState<Leaderboard[]>([]);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [competitions, setCompetitions] = useState<Option[]>([]);
  const [levels, setLevels] = useState<Option[]>([]);
  const [subjects, setSubjects] = useState<Array<Option & { educationLevel: { id: string; name: string } }>>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [prizeDraft, setPrizeDraft] = useState<Partial<Prize> | null>(null);
  const [uploading, setUploading] = useState(false);
  const [winnerPrize, setWinnerPrize] = useState<Prize | null>(null);
  const [clearing, setClearing] = useState<Prize | null>(null);
  const [profileDraft, setProfileDraft] = useState<{ userId: string; fullName: string; schoolName: string; gender: "MALE" | "FEMALE"; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<{ kind: "LEADERBOARD" | "PRIZE"; id: string; name: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [main, competitionRows, master] = await Promise.all([
        adminFetch<{ leaderboards: Leaderboard[]; prizes: Prize[] }>("/api/admin/leaderboards"),
        adminFetch<{ competitions: Array<{ id: string; name: string }> }>("/api/admin/competitions"),
        adminFetch<{ subjects: Array<{ id: string; name: string; educationLevel: { id: string; name: string } }>; levels: Array<{ id: string; name: string; code: string }> }>("/api/admin/master/subjects"),
      ]);
      setLeaderboards(main.leaderboards);
      setPrizes(main.prizes);
      setCompetitions(competitionRows.competitions);
      setLevels(master.levels.map((l) => ({ id: l.id, name: l.name, code: l.code })));
      setSubjects(master.subjects);
    } catch (error) {
      toast(errorMessage(error), "danger");
    }
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat konfigurasi saat panel dibuka
    void load();
  }, [load]);

  const remove = async (target: { kind: "LEADERBOARD" | "PRIZE"; id: string; name: string }) => {
    setBusy(true);
    try {
      await adminFetch("/api/admin/leaderboards", "DELETE", { kind: target.kind, id: target.id });
      toast(`${target.name} dihapus.`, "warning");
      setRemoving(null);
      await load();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const editLeaderboard = (r: Leaderboard) => setDraft({
    id: r.id, name: r.name, description: r.description ?? "", rankingMode: r.rankingMode,
    participantCategory: r.participantCategory, competitionId: r.competitionId ?? "", educationLevelId: r.educationLevelId ?? "",
    subjectId: r.subjectId ?? "", columns: r.columns, rankOrder: r.rankOrder,
    minLoyaltyPoints: r.minLoyaltyPoints, minScorePoints: r.minScorePoints,
  });

  const saveLeaderboard = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await adminFetch("/api/admin/leaderboards", "POST", {
        ...draft,
        id: draft.id,
        competitionId: draft.competitionId || null,
        educationLevelId: draft.educationLevelId || null,
        subjectId: draft.subjectId || null,
        columnOrder: draft.columns,
      });
      toast(draft.id ? "Leaderboard diperbarui." : "Leaderboard tersimpan sebagai draft.", "success");
      setDraft(null);
      await load();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const publish = async (row: Leaderboard) => {
    setBusy(true);
    try {
      await adminFetch("/api/admin/leaderboards", "PATCH", { action: "publish", id: row.id });
      toast("Leaderboard dipublikasikan.", "success");
      await load();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const uploadPrize = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/admin/leaderboard-prizes/images", { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Gambar gagal diunggah.");
      setPrizeDraft((current) => current ? { ...current, imageKey: body.key } : current);
      toast("Gambar hadiah diunggah.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Gambar hadiah gagal diunggah.", "danger");
    } finally {
      setUploading(false);
    }
  };

  const savePrize = async () => {
    if (!prizeDraft) return;
    setBusy(true);
    try {
      await adminFetch("/api/admin/leaderboards", "POST", {
        kind: "PRIZE",
        prizeKind: prizeDraft.kind,
        periodMonth: prizeDraft.periodMonth || null,
        id: prizeDraft.id,
        name: prizeDraft.name,
        description: prizeDraft.description,
        imageKey: prizeDraft.imageKey,
        tier: prizeDraft.tier,
        minimumParticipants: prizeDraft.minimumParticipants,
        status: prizeDraft.status,
        competitionId: prizeDraft.competitionId || null,
        educationLevelId: prizeDraft.educationLevelId || null,
        subjectId: prizeDraft.subjectId || null,
      });
      toast("Hadiah tersimpan.", "success");
      setPrizeDraft(null);
      await load();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const patchPrize = async (body: { action: "prize-status"; id: string; status: Prize["status"] } | { action: "clear-winner"; id: string }, message: string) => {
    setBusy(true);
    try {
      await adminFetch("/api/admin/leaderboards", "PATCH", body);
      toast(message, "success");
      setClearing(null);
      await load();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const saveWinnerProfile = async () => {
    if (!profileDraft) return;
    setBusy(true);
    try {
      await adminFetch(`/api/admin/participants/${profileDraft.userId}`, "PATCH", {
        action: "edit-profile",
        fullName: profileDraft.fullName,
        schoolName: profileDraft.schoolName,
        gender: profileDraft.gender,
        reason: profileDraft.reason,
      });
      toast("Profil juara diperbarui. Skor dan medali tidak berubah.", "success");
      setProfileDraft(null);
      await load();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const leaderboardColumns: Column<Leaderboard>[] = [
    { key: "name", header: "Leaderboard", value: (r) => r.name, render: (r) => <span className="flex flex-col"><b>{r.name}</b><span className="text-xs text-ink-muted">{r.rankingMode === "SCORE" ? "Poin skor" : "Poin loyalti"} · {r.participantCategory}</span></span> },
    { key: "status", header: "Status", value: (r) => r.status, render: (r) => <StatusPill status={r.status === "PUBLISHED" ? "ACTIVE" : r.status} label={{ DRAFT: "Draft", PUBLISHED: "Publik", SUPERSEDED: "Digantikan", INACTIVE: "Nonaktif" }[r.status]} /> },
    {
      key: "actions",
      header: "Aksi",
      align: "right",
      value: () => "",
      render: (r) => (
        <span className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <AdminButton variant="ghost" icon="edit" onClick={() => editLeaderboard(r)}>Edit</AdminButton>
          <AdminButton variant="ghost" icon="trash" disabled={busy} onClick={() => setRemoving({ kind: "LEADERBOARD", id: r.id, name: r.name })}>Hapus</AdminButton>
        </span>
      ),
    },
  ];

  const prizeCard = (prize: Prize) => (
    <article key={prize.id} className="grid gap-3 rounded-2xl border border-line bg-surface p-4 md:grid-cols-[1fr_auto]">
      <div className="flex flex-col gap-1">
        {prize.kind === "LOYALTY" ? (
          <>
            <b>{prize.name} · {prizeMonthLabel(prize.periodMonth ?? "")}</b>
            <span className="text-sm text-ink-muted">{prize.statusLabel}</span>
          </>
        ) : (
          <>
            <b>{prize.name} · Tingkat {prize.tier}</b>
            <span className="text-sm text-ink-muted">{prize.statusLabel} · Target VIP {prize.minimumParticipants}</span>
            {prize.competition && prize.subject
              ? <span className="text-xs text-ink-muted">{prize.competition.name} · {prize.subject.name}{prize.educationLevel ? ` · ${prize.educationLevel.name}` : ""}</span>
              : <span className="text-xs font-semibold">Event dan mapel belum dipilih. Klik Edit untuk melengkapi.</span>}
            <span className="text-xs text-ink-muted">Peserta: {prize.counts.total} · VIP: {prize.counts.vip} · Gratis: {prize.counts.free}</span>
          </>
        )}
        {prize.winnerUser && <span className="text-sm font-semibold">Juara 1: {prize.winnerUser.profile?.fullName ?? prize.winnerUser.name}</span>}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <AdminButton icon="check" disabled={busy || !prize.eligible} onClick={() => setWinnerPrize(prize)}>{prize.winnerUserId ? "Ganti juara" : "Konfirmasi juara"}</AdminButton>
        {prize.winnerUserId && <AdminButton disabled={busy} onClick={() => setClearing(prize)}>Batalkan juara</AdminButton>}
        <AdminButton disabled={busy} onClick={() => void patchPrize({ action: "prize-status", id: prize.id, status: prize.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }, prize.status === "ACTIVE" ? `${prize.name} dinonaktifkan.` : `${prize.name} diaktifkan.`)}>{prize.status === "ACTIVE" ? "Nonaktifkan" : "Aktifkan"}</AdminButton>
        <AdminButton icon="edit" onClick={() => setPrizeDraft(prize)}>Edit</AdminButton>
        {!prize.winnerUserId && <AdminButton variant="ghost" icon="trash" disabled={busy} onClick={() => setRemoving({ kind: "PRIZE", id: prize.id, name: prize.name })}>Hapus</AdminButton>}
        {prize.winnerUser && <AdminButton onClick={() => setProfileDraft({
          userId: prize.winnerUser!.id,
          fullName: prize.winnerUser!.profile?.fullName ?? prize.winnerUser!.name,
          schoolName: prize.winnerUser!.profile?.schoolName ?? "",
          gender: prize.winnerUser!.profile?.gender === "FEMALE" ? "FEMALE" : "MALE",
          reason: "",
        })}>Edit Profil Juara</AdminButton>}
      </div>
    </article>
  );

  return (
    <>
      <PageHeader title="Kelola Leaderboard" subtitle="Konfigurasi ranking yang dipublikasikan, hadiah utama, dan profil juara" showBack={false} />
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminStat label="Leaderboard" value={leaderboards.length} icon="medal" />
        <AdminStat label="Publik" value={leaderboards.filter((r) => r.status === "PUBLISHED").length} icon="check" />
        <AdminStat label="Hadiah" value={prizes.length} icon="star" />
      </div>
      <p className="rounded-2xl bg-brand-blue-soft px-4 py-3 text-sm text-brand-blue-deep">
        <b>Leaderboard per mata pelajaran muncul otomatis</b> di halaman peserta begitu ranking mapel tersebut dipublikasikan (menu Ranking) — tidak perlu dibuat manual.
        Konfigurasi di bawah ini opsional: dipakai untuk judul/deskripsi dan kolom yang ditampilkan; yang paling spesifik (mapel &gt; jenjang &gt; event) diutamakan.
      </p>
      <div className="flex justify-end">
        <AdminButton icon="plus" variant="primary" onClick={() => setDraft(emptyDraft())}>Tambah leaderboard</AdminButton>
      </div>
      <DataTable columns={leaderboardColumns} rows={leaderboards} getKey={(r) => r.id} emptyText="Belum ada leaderboard." onRowClick={editLeaderboard} />
      {leaderboards.map((row) => row.status !== "PUBLISHED" && (
        <AdminButton key={row.id} onClick={() => void publish(row)} disabled={busy}>Publikasikan {row.name}</AdminButton>
      ))}

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Hadiah Utama</h2><AdminButton icon="plus" onClick={() => setPrizeDraft({ kind: "SUBJECT", name: "", description: "", tier: 3, minimumParticipants: 500, status: "ACTIVE", competitionId: "", educationLevelId: "", subjectId: "" })}>Tambah hadiah</AdminButton></div>
        <p className="text-sm text-ink-muted">Untuk peringkat 1 leaderboard skor mapel, jika jumlah peserta VIP mapel itu mencapai target.</p>
        {prizes.filter((prize) => prize.kind === "SUBJECT").map(prizeCard)}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Hadiah Poin Loyalti</h2><AdminButton icon="plus" onClick={() => setPrizeDraft({ kind: "LOYALTY", name: "", description: "", status: "ACTIVE", periodMonth: currentPrizeMonth() })}>Tambah hadiah bulanan</AdminButton></div>
        <p className="text-sm text-ink-muted">Satu hadiah per bulan untuk juara 1 leaderboard poin loyalti.</p>
        {prizes.filter((prize) => prize.kind === "LOYALTY").map(prizeCard)}
      </section>

      <SidePanel open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Edit leaderboard" : "Leaderboard baru"} wide>
        {draft && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Nama<TextInput value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Deskripsi<TextArea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Mode ranking<select className="h-11 rounded-xl border border-line px-3" value={draft.rankingMode} onChange={(e) => setDraft({ ...draft, rankingMode: e.target.value as Draft["rankingMode"] })}><option value="SCORE">Poin Skor</option><option value="LOYALTY">Poin Loyalti</option></select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Kategori peserta<select className="h-11 rounded-xl border border-line px-3" value={draft.participantCategory} onChange={(e) => setDraft({ ...draft, participantCategory: e.target.value as Draft["participantCategory"] })}><option value="ALL">Semua</option><option value="VIP">VIP</option><option value="FREE">Gratis</option></select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Event<select className="h-11 rounded-xl border border-line px-3" value={draft.competitionId} onChange={(e) => setDraft({ ...draft, competitionId: e.target.value })}><option value="">Semua event</option>{competitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Jenjang<select className="h-11 rounded-xl border border-line px-3" value={draft.educationLevelId} onChange={(e) => setDraft({ ...draft, educationLevelId: e.target.value, subjectId: "" })}><option value="">Semua jenjang</option>{levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Mata pelajaran<select className="h-11 rounded-xl border border-line px-3" value={draft.subjectId} onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}><option value="">Semua bidang</option>{subjects.filter((item) => !draft.educationLevelId || item.educationLevel.id === draft.educationLevelId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Urutan ranking<select className="h-11 rounded-xl border border-line px-3" value={draft.rankOrder} onChange={(e) => setDraft({ ...draft, rankOrder: e.target.value as Draft["rankOrder"] })}><option value="DESC">Tertinggi ke terendah</option><option value="ASC">Terendah ke tertinggi</option></select></label>
            </div>
            <fieldset className="grid gap-2 rounded-2xl border border-line p-3 sm:grid-cols-2">
              <legend className="px-1 text-sm font-semibold">Kolom ditampilkan</legend>
              {COLUMN_OPTIONS.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.columns.includes(value)} onChange={(e) => setDraft({ ...draft, columns: e.target.checked ? [...draft.columns, value] : draft.columns.filter((column) => column !== value) })} />{label}</label>
              ))}
            </fieldset>
            {draft.rankingMode === "LOYALTY" && <label className="flex flex-col gap-1.5 text-sm font-semibold">Filter poin loyalti minimal<TextInput type="number" min={0} value={draft.minLoyaltyPoints} onChange={(e) => setDraft({ ...draft, minLoyaltyPoints: Number(e.target.value) })} /></label>}
            {draft.rankingMode === "SCORE" && <label className="flex flex-col gap-1.5 text-sm font-semibold">Filter poin skor minimal<TextInput type="number" min={0} value={draft.minScorePoints} onChange={(e) => setDraft({ ...draft, minScorePoints: Number(e.target.value) })} /></label>}
            <AdminButton variant="primary" disabled={busy || draft.name.trim().length < 3} onClick={() => void saveLeaderboard()}>{busy ? "Menyimpan…" : "Simpan draft"}</AdminButton>
          </div>
        )}
      </SidePanel>

      <SidePanel open={!!prizeDraft} onClose={() => setPrizeDraft(null)} title={prizeDraft?.kind === "LOYALTY" ? "Hadiah poin loyalti" : "Hadiah utama"} wide>
        {prizeDraft && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Nama hadiah<TextInput value={prizeDraft.name ?? ""} onChange={(e) => setPrizeDraft({ ...prizeDraft, name: e.target.value })} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Deskripsi<TextArea value={prizeDraft.description ?? ""} onChange={(e) => setPrizeDraft({ ...prizeDraft, description: e.target.value })} /></label>
            {prizeDraft.kind === "LOYALTY" ? (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Bulan<TextInput type="month" value={prizeDraft.periodMonth ?? ""} onChange={(e) => setPrizeDraft({ ...prizeDraft, periodMonth: e.target.value })} /></label>
            ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Tingkat<select className="h-11 rounded-xl border border-line px-3" value={prizeDraft.tier ?? 3} onChange={(e) => { const tier = Number(e.target.value); setPrizeDraft({ ...prizeDraft, tier, minimumParticipants: tier === 1 ? 1500 : tier === 2 ? 1000 : 500 }); }}><option value={1}>Hadiah Utama 1 · 1500 peserta</option><option value={2}>Hadiah Utama 2 · 1000 peserta</option><option value={3}>Hadiah Utama 3 · 500 peserta</option></select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Minimal peserta VIP<TextInput type="number" min={1} value={prizeDraft.minimumParticipants ?? 500} onChange={(e) => setPrizeDraft({ ...prizeDraft, minimumParticipants: Number(e.target.value) })} /></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Event<select className="h-11 rounded-xl border border-line px-3" value={prizeDraft.competitionId ?? ""} onChange={(e) => setPrizeDraft({ ...prizeDraft, competitionId: e.target.value })}><option value="">Pilih event</option>{competitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Jenjang<select className="h-11 rounded-xl border border-line px-3" value={prizeDraft.educationLevelId ?? ""} onChange={(e) => setPrizeDraft({ ...prizeDraft, educationLevelId: e.target.value, subjectId: "" })}><option value="">Pilih jenjang</option>{levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Mata pelajaran<select className="h-11 rounded-xl border border-line px-3" value={prizeDraft.subjectId ?? ""} onChange={(e) => setPrizeDraft({ ...prizeDraft, subjectId: e.target.value })}><option value="">Pilih mapel</option>{subjects.filter((item) => !prizeDraft.educationLevelId || item.educationLevel.id === prizeDraft.educationLevelId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            </div>
            )}
            <label className="flex flex-col gap-2 text-sm font-semibold">Gambar hadiah
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadPrize(file); }} />
            </label>
            <AdminButton variant="primary" disabled={busy || uploading || (prizeDraft.name ?? "").trim().length < 3 || (prizeDraft.kind === "LOYALTY" ? !prizeDraft.periodMonth : !prizeDraft.competitionId || !prizeDraft.educationLevelId || !prizeDraft.subjectId)} onClick={() => void savePrize()}>{busy ? "Menyimpan…" : "Simpan hadiah"}</AdminButton>
          </div>
        )}
      </SidePanel>
      <WinnerPanel prize={winnerPrize} onClose={() => setWinnerPrize(null)} onDone={() => { setWinnerPrize(null); void load(); }} />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        danger
        title={`Hapus ${removing?.name ?? ""}?`}
        text={removing?.kind === "PRIZE"
          ? "Hadiah ini dihapus permanen. Tindakan tercatat di audit log."
          : "Konfigurasi ini dihapus permanen. Leaderboard otomatis per mapel (dari ranking yang dipublikasikan) tetap tampil dengan tampilan bawaan."}
        confirmLabel="Hapus"
        onConfirm={() => {
          if (removing && !busy) void remove(removing);
        }}
      />
      <ConfirmDialog
        open={!!clearing}
        onClose={() => setClearing(null)}
        danger
        title={`Batalkan juara ${clearing?.name ?? ""}?`}
        text="Nama juara dihapus dari leaderboard peserta dan hadiah kembali tanpa juara. Tindakan tercatat di audit log."
        confirmLabel="Batalkan juara"
        onConfirm={() => {
          if (clearing && !busy) void patchPrize({ action: "clear-winner", id: clearing.id }, "Juara dibatalkan.");
        }}
      />
      <SidePanel open={!!profileDraft} onClose={() => setProfileDraft(null)} title="Edit Profil Juara" wide>
        {profileDraft && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Nama lengkap<TextInput value={profileDraft.fullName} onChange={(e) => setProfileDraft({ ...profileDraft, fullName: e.target.value })} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Asal sekolah/instansi<TextInput value={profileDraft.schoolName} onChange={(e) => setProfileDraft({ ...profileDraft, schoolName: e.target.value })} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Gender<select className="h-11 rounded-xl border border-line px-3" value={profileDraft.gender} onChange={(e) => setProfileDraft({ ...profileDraft, gender: e.target.value as "MALE" | "FEMALE" })}><option value="MALE">Laki-laki</option><option value="FEMALE">Perempuan</option></select></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Alasan perubahan<TextArea value={profileDraft.reason} onChange={(e) => setProfileDraft({ ...profileDraft, reason: e.target.value })} /></label>
            <p className="text-xs text-ink-muted">Perubahan tidak mengubah skor, peringkat, atau medali. Semua perubahan dicatat di audit log.</p>
            <AdminButton variant="primary" disabled={busy || profileDraft.fullName.trim().length < 2 || profileDraft.schoolName.trim().length < 2 || profileDraft.reason.trim().length < 3} onClick={() => void saveWinnerProfile()}>{busy ? "Menyimpan…" : "Simpan profil"}</AdminButton>
          </div>
        )}
      </SidePanel>
    </>
  );
}

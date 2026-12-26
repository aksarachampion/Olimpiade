"use client";

import { useState } from "react";
import { AdminButton, ConfirmDialog, SidePanel, StatusPill, TextInput, useToast } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { BIG_REWARD_DEFAULT_PARTICIPANTS, MAIN_REWARD_DEFAULT_PARTICIPANTS, MAIN_REWARD_DEFAULT_WINS, MAIN_REWARD_LEVELS } from "@/lib/reward";
import type { RewardPrize } from "./types";

type Level = { id: string; code: string };
type Draft = Omit<RewardPrize, "id" | "competition" | "winners"> & { id?: string; winners: number };

const imageUrl = (key: string) => `/api/admin/leaderboard-prizes/images?key=${encodeURIComponent(key)}`;
const levelLabel = (levels: Level[], id: string | null) => MAIN_REWARD_LEVELS.find((l) => l.code === levels.find((x) => x.id === id)?.code)?.label ?? "";

/** Pengaturan hadiah: sekali isi, berlaku otomatis ke semua mapel (Big) atau satu jenjang (Main). */
export function PrizeSettings({ prizes, levels, competitions, onChanged }: { prizes: RewardPrize[]; levels: Level[]; competitions: Array<{ id: string; name: string }>; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<RewardPrize | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const run = async (job: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await job();
      toast(message, "success");
      setDraft(null);
      await onChanged();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/admin/leaderboard-prizes/images", { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Gambar gagal diunggah.");
      setDraft((d) => (d ? { ...d, imageKey: body.key } : d));
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setUploading(false);
    }
  };

  const save = () => {
    if (!draft) return;
    const { id, kind, name, imageKey, minimumParticipants, minimumWins, status, competitionId, educationLevelId } = draft;
    void run(() => adminFetch("/api/admin/rewards", "POST", { id, kind, name, imageKey, minimumParticipants, minimumWins, status, competitionId: competitionId || null, educationLevelId }), "Hadiah tersimpan.");
  };

  const newDraft = (kind: "BIG" | "MAIN", educationLevelId: string | null = null): Draft => ({
    kind, name: "", imageKey: null, status: "ACTIVE", competitionId: null, educationLevelId, winners: 0,
    minimumParticipants: kind === "BIG" ? BIG_REWARD_DEFAULT_PARTICIPANTS : MAIN_REWARD_DEFAULT_PARTICIPANTS,
    minimumWins: kind === "BIG" ? 1 : MAIN_REWARD_DEFAULT_WINS,
  });

  const card = (p: RewardPrize) => (
    <article key={p.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex gap-3">
        {p.imageKey && (
          // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
          <img src={imageUrl(p.imageKey)} alt="" className="size-20 flex-none rounded-xl bg-canvas object-contain" />
        )}
        <div className="flex min-w-0 flex-col items-start gap-1">
          <b>{p.name}</b>
          <span className="text-sm text-ink-muted">Minimal {p.minimumParticipants.toLocaleString("id-ID")} peserta per mapel{p.kind === "MAIN" ? ` · minimal ${p.minimumWins} juara 1` : ""}</span>
          <span className="text-xs text-ink-muted">{p.competition?.name ?? "Semua event"}</span>
          <StatusPill status={p.status} label={p.status === "ACTIVE" ? "Aktif" : "Nonaktif"} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <AdminButton icon="edit" disabled={busy} onClick={() => setDraft(p)}>Edit</AdminButton>
        <AdminButton disabled={busy} onClick={() => void run(() => adminFetch("/api/admin/leaderboards", "PATCH", { action: "prize-status", id: p.id, status: p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }), p.status === "ACTIVE" ? "Hadiah dinonaktifkan." : "Hadiah diaktifkan.")}>{p.status === "ACTIVE" ? "Nonaktifkan" : "Aktifkan"}</AdminButton>
        {p.winners === 0 && <AdminButton variant="ghost" icon="trash" disabled={busy} onClick={() => setRemoving(p)}>Hapus</AdminButton>}
      </div>
    </article>
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Big Reward</h2>
          <AdminButton icon="plus" onClick={() => setDraft(newDraft("BIG"))}>Tambah Big Reward</AdminButton>
        </div>
        <p className="text-sm text-ink-muted">Cukup diisi sekali. Otomatis terbuka di setiap mapel dan jenjang yang jumlah pesertanya (VIP + Gratis) mencapai target.</p>
        <div className="grid gap-3 lg:grid-cols-2">{prizes.filter((p) => p.kind === "BIG").map(card)}</div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Main Reward</h2>
        <p className="text-sm text-ink-muted">Satu hadiah per jenjang, untuk peserta VIP yang juara 1 di beberapa mapel pada event yang sama.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {MAIN_REWARD_LEVELS.map((l) => {
            const level = levels.find((x) => x.code === l.code);
            const mine = prizes.filter((p) => p.kind === "MAIN" && p.educationLevelId === level?.id);
            return (
              <div key={l.code} className="flex flex-col gap-3 rounded-3xl bg-canvas p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">{l.label}</h3>
                  <AdminButton icon="plus" disabled={!level} onClick={() => setDraft(newDraft("MAIN", level!.id))}>{mine.length ? "Khusus event lain" : "Atur hadiah"}</AdminButton>
                </div>
                {mine.length ? mine.map(card) : <p className="text-sm text-ink-muted">Belum ada hadiah untuk jenjang ini.</p>}
              </div>
            );
          })}
        </div>
      </section>

      <SidePanel open={!!draft} onClose={() => setDraft(null)} title={draft?.kind === "MAIN" ? `Main Reward ${levelLabel(levels, draft.educationLevelId)}` : "Big Reward"}>
        {draft && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Nama hadiah<TextInput value={draft.name} maxLength={150} placeholder={draft.kind === "BIG" ? "MacBook Air" : "iPhone 15 Pro Max"} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Minimal peserta per mapel (VIP + Gratis)<TextInput type="number" min={1} value={draft.minimumParticipants || ""} onChange={(e) => setDraft({ ...draft, minimumParticipants: Number(e.target.value) })} /></label>
            {draft.kind === "MAIN" && <label className="flex flex-col gap-1.5 text-sm font-semibold">Minimal jumlah juara 1<TextInput type="number" min={1} value={draft.minimumWins || ""} onChange={(e) => setDraft({ ...draft, minimumWins: Number(e.target.value) })} /></label>}
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Berlaku untuk
              <select className="h-12 rounded-2xl bg-canvas px-4 font-normal disabled:opacity-60" disabled={draft.winners > 0} value={draft.competitionId ?? ""} onChange={(e) => setDraft({ ...draft, competitionId: e.target.value || null })}>
                <option value="">Semua event</option>
                {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">Status
              <select className="h-12 rounded-2xl bg-canvas px-4 font-normal" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Draft["status"] })}><option value="ACTIVE">Aktif</option><option value="INACTIVE">Nonaktif</option></select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-semibold">Gambar hadiah (JPG, PNG, WebP, maks. 4 MB)
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); }} />
            </label>
            {draft.imageKey && (
              // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
              <img src={imageUrl(draft.imageKey)} alt="Gambar hadiah" className="max-h-56 w-full rounded-2xl bg-canvas object-contain" />
            )}
            <AdminButton variant="primary" disabled={busy || uploading || draft.name.trim().length < 3 || draft.minimumParticipants < 1 || draft.minimumWins < 1} onClick={save}>{uploading ? "Mengunggah gambar…" : busy ? "Menyimpan…" : "Simpan hadiah"}</AdminButton>
          </div>
        )}
      </SidePanel>
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} danger title={`Hapus ${removing?.name ?? ""}?`} text="Pengaturan hadiah ini dihapus permanen." confirmLabel="Hapus"
        onConfirm={() => { if (removing) void run(() => adminFetch("/api/admin/leaderboards", "DELETE", { kind: "PRIZE", id: removing.id }), "Hadiah dihapus."); }} />
    </div>
  );
}

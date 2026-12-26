"use client";

import { useState } from "react";
import { AdminButton, TextArea, TextInput, useToast } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import type { Candidate, Winner } from "./types";

export type WinnerTarget = { mode: "confirm"; candidate: Candidate; existing: Winner | null } | { mode: "edit"; winner: Winner };

/** Data pemenang + pratinjau poster. Dipakai untuk konfirmasi baru maupun mengubah draft. */
export function WinnerForm({ target, onDone }: { target: WinnerTarget; onDone: () => void }) {
  const toast = useToast();
  const existing = target.mode === "edit" ? target.winner : target.existing;
  const candidate = target.mode === "confirm" ? target.candidate : null;
  const replacing = !!candidate && !!existing && existing.userId !== candidate.userId;
  const saved = replacing ? null : existing;
  const published = existing?.status === "PUBLISHED";

  const [name, setName] = useState(saved?.displayName ?? candidate?.name ?? "");
  const [school, setSchool] = useState(saved?.displaySchool ?? candidate?.school ?? "");
  const [achievement, setAchievement] = useState(saved?.achievement ?? "");
  const [busy, setBusy] = useState(false);

  const posterUrl = () => {
    const params = new URLSearchParams(saved ? { winnerId: saved.id } : { slotKey: candidate!.slotKey, userId: candidate!.userId, competitionId: candidate!.competitionId });
    params.set("name", name.trim());
    params.set("school", school.trim());
    params.set("achievement", achievement.trim() || (saved?.defaultAchievement ?? candidate!.defaultAchievement));
    return `/api/admin/rewards/poster?${params}`;
  };
  const [preview, setPreview] = useState(posterUrl);
  const [failed, setFailed] = useState(false);
  const stale = preview !== posterUrl();

  const save = async (publish: boolean) => {
    setBusy(true);
    const fields = { displayName: name.trim(), displaySchool: school.trim(), achievement: achievement.trim() || null };
    try {
      if (candidate) {
        await adminFetch("/api/admin/rewards", "PATCH", { action: "confirm", slotKey: candidate.slotKey, userId: candidate.userId, competitionId: candidate.competitionId, replace: replacing, publish, ...fields });
      } else {
        await adminFetch("/api/admin/rewards", "PATCH", { action: "edit", id: saved!.id, ...fields });
        if (publish) await adminFetch("/api/admin/rewards", "PATCH", { action: "publish", id: saved!.id });
      }
      toast(publish ? `${fields.displayName} resmi diumumkan ke publik.` : "Tersimpan sebagai draft.", "success");
      onDone();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const invalid = busy || name.trim().length < 2 || school.trim().length < 2;
  return (
    <div className="flex flex-col gap-4">
      {replacing && <p className="rounded-2xl bg-warning-soft p-3 text-sm text-warning-ink">Draft atas nama <b>{existing!.displayName}</b> akan diganti menjadi <b>{candidate!.name}</b>. Data lama tetap ada di riwayat.</p>}
      {published ? (
        <p className="rounded-2xl bg-canvas p-3 text-sm">Pemenang ini sudah dipublikasikan. Kembalikan ke Draft dulu untuk mengubah datanya.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Nama di poster<TextInput value={name} maxLength={150} onChange={(e) => setName(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Asal sekolah/universitas<TextInput value={school} maxLength={200} onChange={(e) => setSchool(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">Pencapaian (opsional)
            <TextArea rows={2} value={achievement} maxLength={200} placeholder={saved?.defaultAchievement ?? candidate?.defaultAchievement} onChange={(e) => setAchievement(e.target.value)} />
          </label>
          <p className="text-xs text-ink-muted">Yang berubah hanya tampilan pengumuman. Profil akun, skor, dan peringkat peserta tidak berubah.</p>
        </>
      )}
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">Preview Poster</h3>
        {stale && <AdminButton icon="refresh" onClick={() => { setFailed(false); setPreview(posterUrl()); }}>Perbarui preview</AdminButton>}
      </div>
      {failed ? (
        <p role="alert" className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">Poster gagal dibuat. Coba perbarui preview atau muat ulang halaman.</p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- poster dirender dinamis oleh server
        <img key={preview} src={preview} alt={`Preview poster ${name}`} width={1080} height={1350} onError={() => setFailed(true)} className={`mx-auto h-auto w-full max-w-md rounded-2xl bg-canvas ${stale ? "opacity-50" : ""}`} />
      )}
      {!published && (
        <div className="flex flex-wrap justify-end gap-2">
          <AdminButton disabled={invalid} onClick={() => void save(false)}>Simpan draft</AdminButton>
          <AdminButton variant="primary" icon="check" disabled={invalid} onClick={() => void save(true)}>{busy ? "Memproses…" : candidate ? "Konfirmasi & publikasikan" : "Simpan & publikasikan"}</AdminButton>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useState } from "react";
import { AdminButton, Field, SidePanel, TextArea, TextInput, useToast } from "@/components/admin/kit";
import { Icon } from "@/components/ui/icon";
import { Badge, cx } from "@/components/ui/primitives";
import type { MedalCategory } from "@/lib/medal";
import { LoadError, MedalBadge, apiFetch, errorMessage, fmtDuration } from "../_hasil/shared";

type Run = { id: string; version: number; status: "DRAFT" | "PUBLISHED" | "SUPERSEDED"; participantCount: number };
export type BoardSubject = { id: string; event: string; subject: string; level: string; runs: Run[] };
type Row = {
  id: string;
  registrationId: string;
  registrationType: "FREE" | "VIP";
  position: number;
  rank: number;
  name: string;
  school: string;
  totalPoints: number;
  maxPoints: number;
  durationMs: number;
  isTied: boolean;
  medal: MedalCategory | null;
  medalLabel: string;
};
type Preview = { run: Run; rows: Row[] };

/** Run yang ditampilkan: draf terbaru (belum dipublikasikan) bila ada, selain itu yang terbit. */
const shownRun = (s: BoardSubject) => s.runs.find((r) => r.status === "DRAFT") ?? s.runs.find((r) => r.status === "PUBLISHED") ?? null;

/**
 * Leaderboard admin per mapel: urutan peringkat 1 → terakhir, bisa dibuka/tutup per mapel.
 * Admin dapat mengoreksi nama & asal sekolah yang ditampilkan; perubahan ikut tampil di sisi peserta
 * (leaderboard, hasil, sertifikat) tanpa menghilangkan sorotan pemenang (berbasis akun, bukan nama).
 */
export function RankingBoard({ subjects }: { subjects: BoardSubject[] }) {
  const withRuns = subjects.filter((s) => shownRun(s));
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [previews, setPreviews] = useState<Record<string, Preview | { error: string } | undefined>>({});
  const [editing, setEditing] = useState<{ subjectId: string; row: Row } | null>(null);

  const loadPreview = useCallback(async (s: BoardSubject) => {
    const run = shownRun(s);
    if (!run) return;
    try {
      const p = await apiFetch<Preview>(`/api/admin/ranking/runs/${run.id}`);
      setPreviews((prev) => ({ ...prev, [s.id]: p }));
    } catch (err) {
      setPreviews((prev) => ({ ...prev, [s.id]: { error: errorMessage(err, "Peringkat gagal dimuat.") } }));
    }
  }, []);

  const toggle = (s: BoardSubject) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(s.id)) next.delete(s.id);
      else {
        next.add(s.id);
        const cached = previews[s.id];
        if (!cached || "error" in cached || cached.run.id !== shownRun(s)?.id) void loadPreview(s);
      }
      return next;
    });
  };

  const setAll = (open: boolean) => {
    if (!open) { setOpenIds(new Set()); return; }
    setOpenIds(new Set(withRuns.map((s) => s.id)));
    for (const s of withRuns) {
      const cached = previews[s.id];
      if (!cached || "error" in cached || cached.run.id !== shownRun(s)?.id) void loadPreview(s);
    }
  };

  if (withRuns.length === 0) return null;

  return (
    <section className="flex flex-col gap-3" aria-label="Urutan peringkat per mapel">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-semibold">Urutan peringkat per mapel</h2>
          <p className="text-sm text-ink-muted">Peringkat 1 sampai terakhir dari run terbaru (draf sebelum dipublikasikan, atau yang sudah terbit). Klik nama untuk mengoreksi nama/sekolah.</p>
        </div>
        <span className="flex gap-1.5">
          <AdminButton variant="ghost" onClick={() => setAll(true)}>Buka semua</AdminButton>
          <AdminButton variant="ghost" onClick={() => setAll(false)}>Tutup semua</AdminButton>
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {withRuns.map((s) => {
          const run = shownRun(s)!;
          const isOpen = openIds.has(s.id);
          const p = previews[s.id];
          return (
            <div key={s.id} className="overflow-hidden rounded-2xl border border-line-soft bg-surface">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(s)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-canvas"
              >
                <Icon name="chevronRight" size={18} className={cx("flex-none transition-transform", isOpen && "rotate-90")} />
                <span className="font-semibold">{s.subject} <span className="font-normal text-ink-muted">· {s.level}</span></span>
                <span className="text-xs text-ink-muted">{s.event}</span>
                <span className="ml-auto flex items-center gap-2 text-xs">
                  <Badge tone={run.status === "PUBLISHED" ? "green" : "amber"}>{run.status === "PUBLISHED" ? "Terbit" : "Draf"} v{run.version}</Badge>
                  <span className="tabular text-ink-muted">{run.participantCount} peserta</span>
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-line-soft">
                  {!p && <p className="px-4 py-3 text-sm text-ink-muted">Memuat peringkat…</p>}
                  {p && "error" in p && <div className="p-3"><LoadError message={p.error} onRetry={() => void loadPreview(s)} /></div>}
                  {p && !("error" in p) && (
                    <ol className="flex max-h-[520px] flex-col overflow-y-auto">
                      {p.rows.length === 0 && <li className="px-4 py-4 text-sm text-ink-muted">Run ini tidak berisi peserta.</li>}
                      {p.rows.map((r) => (
                        <li key={r.id} className="flex items-center gap-3 border-t border-line-soft px-4 py-2.5 first:border-t-0">
                          <span className={cx(
                            "tabular flex size-9 flex-none items-center justify-center rounded-xl text-sm font-bold",
                            r.rank === 1 ? "bg-brand-lime text-brand-navy" : r.rank <= 3 ? "bg-brand-blue-soft text-brand-blue-deep" : "bg-canvas text-ink-muted",
                          )}>
                            {r.rank}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditing({ subjectId: s.id, row: r })}
                            className="group flex min-w-0 flex-1 flex-col text-left"
                            title="Ubah nama/sekolah yang ditampilkan"
                          >
                            <span className="flex items-center gap-1.5 font-medium">
                              <span className="truncate">{r.name}</span>
                              {r.registrationType === "VIP" && <Badge tone="lime">VIP</Badge>}
                              {r.isTied && <span className="text-[11px] font-normal text-warning">seri</span>}
                              <Icon name="edit" size={14} className="flex-none text-ink-muted opacity-0 transition group-hover:opacity-100" />
                            </span>
                            <span className="truncate text-xs text-ink-muted">{r.school}</span>
                          </button>
                          <span className="tabular hidden text-right text-sm sm:block">
                            <b>{r.totalPoints}</b>{r.maxPoints > 0 && <span className="text-xs text-ink-muted"> / {r.maxPoints}</span>}
                            <span className="block text-[11px] text-ink-muted">{fmtDuration(r.durationMs)}</span>
                          </span>
                          <span className="flex-none"><MedalBadge medal={r.medal} label={r.medalLabel} /></span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <EditIdentityDialog
        key={editing?.row.id ?? "none"}
        row={editing?.row ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          const s = withRuns.find((x) => x.id === editing?.subjectId);
          setEditing(null);
          // Nama yang sama bisa muncul di mapel lain (satu pendaftaran) → muat ulang semua yang sedang dibuka.
          for (const other of withRuns) if (openIds.has(other.id) || other.id === s?.id) void loadPreview(other);
        }}
      />
    </section>
  );
}

function EditIdentityDialog({ row, onClose, onSaved }: { row: Row | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(row?.name ?? "");
  const [school, setSchool] = useState(row?.school ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = name.trim().length >= 2 && school.trim().length >= 2;
  const save = async () => {
    if (!row || !valid) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/ranking/participants/${row.registrationId}`, { method: "POST", body: { fullName: name.trim(), schoolName: school.trim(), reason: reason.trim() || undefined } });
      toast(`Nama tampilan ${name.trim()} diperbarui.`, "success");
      onSaved();
    } catch (err) {
      toast(errorMessage(err, "Gagal menyimpan perubahan."), "danger");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SidePanel
      open={!!row}
      onClose={onClose}
      centered
      title="Ubah nama & asal sekolah"
      subtitle={row ? `Peringkat ${row.rank}` : undefined}
      footer={
        <>
          <AdminButton onClick={onClose}>Batal</AdminButton>
          <AdminButton variant="primary" icon="check" disabled={!valid || busy} onClick={() => void save()}>{busy ? "Menyimpan…" : "Simpan"}</AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-muted">
          Perubahan tampil di ranking, leaderboard, halaman Hasil peserta, dan sertifikat yang diterbitkan setelahnya. Profil akun peserta tidak berubah,
          dan sorotan juara milik peserta tetap ada.
        </p>
        <Field label="Nama yang ditampilkan">{(id) => <TextInput id={id} value={name} maxLength={150} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Asal sekolah/universitas">{(id) => <TextInput id={id} value={school} maxLength={200} onChange={(e) => setSchool(e.target.value)} />}</Field>
        <Field label="Alasan (opsional, tercatat di audit log)">{(id) => <TextArea id={id} rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />}</Field>
      </div>
    </SidePanel>
  );
}

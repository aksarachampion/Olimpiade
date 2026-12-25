"use client";

import { useEffect, useState } from "react";
import { AdminButton, SidePanel, TextInput, useToast } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";

type Candidate = { userId: string; name: string; school: string | null; email: string; rank: number; detail: string; blocked: string | null };
type WinnerPrize = { id: string; name: string; kind: "SUBJECT" | "LOYALTY" };

/** Isi panel; dipasang ulang (key) setiap hadiah berganti sehingga state selalu bersih. */
function WinnerForm({ prize, onDone }: { prize: WinnerPrize; onDone: () => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ q: string; rows: Candidate[]; error?: string } | null>(null);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [busy, setBusy] = useState(false);
  const term = q.trim();
  const loading = result?.q !== term;

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await adminFetch<{ candidates: Candidate[] }>(`/api/admin/leaderboard-prizes/candidates?${new URLSearchParams({ prizeId: prize.id, q: term })}`);
        if (active) setResult({ q: term, rows: data.candidates });
      } catch (error) {
        if (active) setResult({ q: term, rows: [], error: errorMessage(error) });
      }
    }, term ? 300 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [prize.id, term]);

  const confirm = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await adminFetch("/api/admin/leaderboards", "PATCH", { action: "assign-winner", id: prize.id, userId: selected.userId });
      toast(`${selected.name} dikonfirmasi sebagai juara 1.`, "success");
      onDone();
    } catch (error) {
      toast(errorMessage(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        {prize.kind === "SUBJECT"
          ? "Hadiah utama hanya bisa diberikan kepada peringkat 1 pada ranking mapel yang sudah dipublikasikan."
          : "Daftar diurutkan dari saldo poin loyalti tertinggi. Pilih juara 1 bulan ini."}
      </p>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">Cari nama peserta
        <TextInput type="search" value={q} maxLength={100} placeholder="Ketik nama, email, atau sekolah" onChange={(e) => setQ(e.target.value)} />
      </label>
      <div role="radiogroup" aria-label="Calon juara" aria-busy={loading} className="flex flex-col gap-2">
        {result?.rows.map((row) => (
          <label key={row.userId} className={`flex items-center gap-3 rounded-2xl border p-3 text-sm ${selected?.userId === row.userId ? "border-brand-blue bg-brand-blue-soft" : "border-line"} ${row.blocked ? "opacity-60" : "cursor-pointer"}`}>
            <input type="radio" name="calon-juara" disabled={!!row.blocked} checked={selected?.userId === row.userId} onChange={() => setSelected(row)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate">{row.name}</b>
              <span className="truncate text-xs text-ink-muted">{[row.school, row.email].filter(Boolean).join(" · ")}</span>
              {row.blocked && <span className="text-xs text-ink-muted">{row.blocked}</span>}
            </span>
            <span className="flex shrink-0 flex-col items-end text-xs"><b>Peringkat {row.rank}</b><span className="text-ink-muted">{row.detail}</span></span>
          </label>
        ))}
        {loading && <p className="text-sm text-ink-muted">Mencari…</p>}
        {!loading && result?.error && <p role="alert" className="text-sm">{result.error}</p>}
        {!loading && !result?.error && result?.rows.length === 0 && (
          <p className="text-sm text-ink-muted">
            {term ? "Tidak ada peserta yang cocok." : prize.kind === "SUBJECT" ? "Belum ada ranking yang dipublikasikan untuk mapel ini." : "Belum ada peserta dengan poin loyalti."}
          </p>
        )}
      </div>
      {selected && <p className="rounded-2xl bg-canvas p-3 text-sm">Juara 1 <b>{prize.name}</b>: <b>{selected.name}</b>. Namanya langsung tampil di leaderboard peserta.</p>}
      <AdminButton variant="primary" icon="check" disabled={busy || !selected} onClick={() => void confirm()}>{busy ? "Menyimpan…" : "Konfirmasi juara"}</AdminButton>
    </div>
  );
}

export function WinnerPanel({ prize, onClose, onDone }: { prize: WinnerPrize | null; onClose: () => void; onDone: () => void }) {
  return (
    <SidePanel open={!!prize} onClose={onClose} title={`Konfirmasi juara${prize ? ` · ${prize.name}` : ""}`} wide>
      {prize && <WinnerForm key={prize.id} prize={prize} onDone={onDone} />}
    </SidePanel>
  );
}

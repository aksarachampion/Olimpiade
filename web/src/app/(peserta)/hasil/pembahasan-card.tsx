"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { ButtonLink, Card } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";

type State = "OPEN" | "LOCKED" | "NOT_PUBLISHED" | "NOT_TAKEN";

/**
 * Kartu "Pembahasan soal" per mapel di halaman Hasil.
 * VIP: langsung terbuka. Gratis: masukkan kunci pembahasan dari panitia.
 */
export function PembahasanCard({ competitionSubjectId, subject, state, registrationType }: { competitionSubjectId: string; subject: string; state: State; registrationType: "VIP" | "FREE" }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const redeem = async (event: { preventDefault(): void }) => {
    event.preventDefault();
    if (!code.trim()) { setError("Masukkan kunci pembahasan."); return; }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/pembahasan/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competitionSubjectId, code }) });
      const body = await readJson(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Kunci gagal dipakai.");
      router.push(`/hasil/pembahasan/${competitionSubjectId}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kunci gagal dipakai.");
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3.5">
      <span className="flex items-center gap-3">
        <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-brand-blue-soft text-brand-blue"><Icon name="book" /></span>
        <span className="flex flex-col">
          <h2 className="text-[17px] font-bold">Pembahasan soal</h2>
          <span className="text-xs text-ink-muted">{subject}{registrationType === "VIP" ? " · benefit VIP" : ""}</span>
        </span>
      </span>
      {state === "OPEN" && (
        <>
          <p className="text-sm leading-relaxed text-ink-muted">Lihat kunci jawaban, jawabanmu, dan penjelasan setiap soal mapel ini.</p>
          <ButtonLink href={`/hasil/pembahasan/${competitionSubjectId}`} variant="blue" className="self-start">
            Buka pembahasan <Icon name="arrowRight" size={16} />
          </ButtonLink>
        </>
      )}
      {state === "LOCKED" && (
        <form onSubmit={redeem} className="flex flex-col gap-2.5">
          <p className="text-sm leading-relaxed text-ink-muted">
            Pembahasan langsung terbuka untuk peserta VIP. Peserta Gratis bisa membukanya dengan <b className="text-ink">kunci pembahasan</b> dari panitia.
          </p>
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Kunci pembahasan
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="PB-XXXXXXXX"
              autoComplete="off"
              maxLength={40}
              className="tabular min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-semibold tracking-wider text-ink outline-none focus:border-brand-blue"
            />
          </label>
          {error && <p role="alert" className="text-xs font-semibold text-danger">{error}</p>}
          <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-1.5 self-start rounded-xl bg-brand-blue px-4 text-sm font-bold text-white hover:bg-brand-blue-deep disabled:opacity-50">
            <Icon name="lock" size={16} /> {busy ? "Membuka…" : "Buka dengan kunci"}
          </button>
        </form>
      )}
      {state === "NOT_TAKEN" && <p className="text-sm text-ink-muted">Pembahasan tersedia untuk peserta yang mengerjakan ujian mapel ini.</p>}
      {state === "NOT_PUBLISHED" && <p className="text-sm text-ink-muted">Pembahasan dibuka setelah hasil mapel ini diumumkan.</p>}
    </Card>
  );
}

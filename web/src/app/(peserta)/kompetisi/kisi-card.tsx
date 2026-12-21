"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Badge, Button, Card, cx } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";

type Claim = { id: string; competitionSubjectId: string; subject: string; ready: boolean };
type RegistrationKisi = {
  id: string;
  competitionName: string;
  kisiQuota: number;
  slotGranted: boolean;
  extraSubjects: number;
  registrationType: "VIP" | "FREE";
  registrationStatus: string;
  eligible: boolean;
  paymentVerified: boolean;
  allowance: number;
  remaining: number;
  claims: Claim[];
  options: Array<{ competitionSubjectId: string; subject: string }>;
};

export function KisiCard() {
  const [registrations, setRegistrations] = useState<RegistrationKisi[]>([]);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [confirming, setConfirming] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/kisi", { cache: "no-store" });
      const body = await readJson<{ registrations?: RegistrationKisi[] }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Hak kisi-kisi gagal dimuat.");
      setRegistrations(body.registrations ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Hak kisi-kisi gagal dimuat."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const toggle = (registration: RegistrationKisi, subjectId: string) => {
    setPicked((current) => {
      const currentIds = current[registration.id] ?? [];
      const selected = currentIds.includes(subjectId)
        ? currentIds.filter((id) => id !== subjectId)
        : currentIds.length >= registration.remaining ? currentIds : [...currentIds, subjectId];
      return { ...current, [registration.id]: selected };
    });
    setConfirming("");
  };

  const submit = async (registration: RegistrationKisi) => {
    const ids = picked[registration.id] ?? [];
    if (!ids.length || busy) return;
    setBusy(registration.id); setError(""); setMessage("");
    try {
      const response = await fetch("/api/kisi/claims", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ registrationId: registration.id, competitionSubjectIds: ids }) });
      const body = await readJson<{ claimed?: number }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Pilihan kisi-kisi gagal disimpan.");
      setPicked((current) => ({ ...current, [registration.id]: [] }));
      setConfirming("");
      setMessage(`${body.claimed} pilihan kisi-kisi berhasil disimpan untuk ${registration.competitionName}.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pilihan kisi-kisi gagal disimpan."); }
    finally { setBusy(""); }
  };

  return (
    <Card as="section" id="kisi-kisi" aria-labelledby="kisi-title" className="flex scroll-mt-24 flex-col gap-4 rounded-[20px] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2"><h2 id="kisi-title" className="text-base font-bold">Kisi-kisi event</h2><Badge tone="blue">Dari pendaftaran</Badge></span>
          <span className="text-[13px] text-ink-muted">Untuk peserta Gratis & VIP dengan kuota terbatas. Pilih sendiri mapelnya: Gratis 1 mapel, VIP 2 mapel, +1 untuk setiap mapel tambahan.</span>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{message}</p>}
      {loading ? <p className="py-4 text-sm text-ink-muted">Memuat pendaftaran…</p> : registrations.length === 0 ? <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted">Kamu belum memiliki pendaftaran event. Daftar event terlebih dahulu untuk melihat hak kisi-kisi.</p> : registrations.map((registration) => {
        const selected = picked[registration.id] ?? [];
        const claimedIds = new Set(registration.claims.map((claim) => claim.competitionSubjectId));
        return <article key={registration.id} className="flex flex-col gap-3 rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{registration.competitionName}</h3><p className="text-xs text-ink-muted">Paket {registration.registrationType} · status {registration.registrationStatus}</p></div><span className="tabular rounded-full bg-canvas px-3 py-1.5 text-xs font-bold">{registration.eligible ? `${registration.claims.length}/${registration.allowance} dipilih` : "Belum tersedia"}</span></div>
          {!registration.eligible ? <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink-muted">{registration.registrationType === "VIP" && !registration.paymentVerified ? "Hak VIP tersedia setelah pembayaran terverifikasi." : registration.registrationStatus !== "ACTIVE" ? "Hak kisi-kisi tersedia setelah pendaftaran aktif." : `Kuota kisi-kisi event ini (${registration.kisiQuota} peserta pertama) sudah habis sebelum pendaftaranmu aktif.`}</p> : <>
            <p className="text-sm text-ink-muted">Kamu mendapat <b className="text-ink">{registration.allowance} kisi-kisi</b>: {registration.registrationType === "FREE" ? "Gratis 1 mapel" : "VIP 2 mapel"}{registration.extraSubjects > 0 ? ` + ${registration.extraSubjects} dari mapel tambahan` : ""}.</p>
            {registration.claims.length > 0 && <ul className="flex flex-col gap-2">{registration.claims.map((claim) => <li key={claim.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-canvas px-3 py-2.5"><Icon name="book" size={17} className="text-brand-blue" /><span className="flex-1 text-sm font-semibold">{claim.subject}</span>{claim.ready ? <a href={`/api/kisi/claims/${claim.id}/file`} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-bold"><Icon name="download" size={14} />Unduh</a> : <span className="text-xs text-ink-muted">Belum tersedia</span>}</li>)}</ul>}
            {registration.remaining > 0 && <>
              {registration.options.length === 0 ? <p className="text-sm text-ink-muted">Belum ada mapel pada pendaftaran ini.</p> : <fieldset><legend className="mb-2 text-sm font-semibold">Pilih {registration.remaining} kisi-kisi lagi</legend><div className="grid gap-2 sm:grid-cols-2">{registration.options.filter((option) => !claimedIds.has(option.competitionSubjectId)).map((option) => { const checked = selected.includes(option.competitionSubjectId); const disabled = !checked && selected.length >= registration.remaining; return <label key={option.competitionSubjectId} className={cx("flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold", checked ? "border-brand-blue bg-brand-blue-tint" : "border-line bg-surface", disabled && "cursor-not-allowed opacity-50")}><input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggle(registration, option.competitionSubjectId)} className="size-4 accent-brand-blue" />{option.subject}</label>; })}</div></fieldset>}
              <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-ink-muted">Pilihan yang disimpan bersifat final.</span>{confirming === registration.id ? <span className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-10 px-3" onClick={() => setConfirming("")}>Batal</Button><Button variant="blue" disabled={busy !== "" || !selected.length} className="min-h-10 px-3" onClick={() => void submit(registration)}>{busy === registration.id ? "Menyimpan…" : `Konfirmasi ${selected.length} pilihan`}</Button></span> : <Button variant="blue" disabled={!selected.length || busy !== ""} className="min-h-10 px-4" onClick={() => setConfirming(registration.id)}>Pilih kisi-kisi ({selected.length}/{registration.remaining})</Button>}</div>
            </>}
          </>}
        </article>;
      })}
    </Card>
  );
}

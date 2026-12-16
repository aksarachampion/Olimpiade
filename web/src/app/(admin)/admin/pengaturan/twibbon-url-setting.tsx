"use client";

import { useEffect, useState } from "react";
import { readJson } from "@/lib/read-json";

export function TwibbonUrlSetting() {
  const [url, setUrl] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings/twibbon-url")
      .then(async (response) => {
        const body = await readJson<{ url?: string }>(response);
        if (!response.ok) throw new Error((typeof body.error === "string" ? body.error : body.error?.message) ?? "Pengaturan Twibbon gagal dimuat.");
        if (active) setUrl(body.url ?? "");
      })
      .catch((error: unknown) => active && setMessage(error instanceof Error ? error.message : "Pengaturan gagal dimuat."));
    return () => { active = false; };
  }, []);

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/settings/twibbon-url", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, reason }),
      });
      const body = await readJson<{ url: string }>(response);
      if (!response.ok) throw new Error((typeof body.error === "string" ? body.error : body.error?.message) ?? "URL gagal disimpan.");
      setUrl(body.url);
      setReason("");
      setMessage("Link Twibbon berhasil disimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "URL gagal disimpan.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface p-5">
      <div><h2 className="font-semibold">Link Twibbon resmi</h2><p className="text-sm text-ink-muted">Peserta akan melihat tautan ini di bawah unggahan bukti Twibbon.</p></div>
      <label className="flex flex-col gap-1 text-sm">URL HTTPS
        <input className="h-11 rounded-xl border border-line bg-surface px-3" type="url" inputMode="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." />
      </label>
      <label className="flex flex-col gap-1 text-sm">Alasan perubahan (audit)
        <input className="h-11 rounded-xl border border-line bg-surface px-3" value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={500} />
      </label>
      <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => void save()} disabled={busy || reason.trim().length < 3} className="min-h-11 rounded-full bg-success px-5 font-semibold text-white disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan link Twibbon"}</button>{message && <p role="status" className="text-sm text-ink-muted">{message}</p>}</div>
    </section>
  );
}

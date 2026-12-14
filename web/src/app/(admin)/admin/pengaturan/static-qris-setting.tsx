"use client";

import { useEffect, useState } from "react";
import { readJson } from "@/lib/read-json";

export function StaticQrisSetting() {
  const [configured, setConfigured] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings/payment-qris").then(async (response) => {
      const body = await readJson<{ configured?: boolean }>(response);
      if (!response.ok) throw new Error((typeof body.error === "string" ? body.error : body.error?.message) ?? "Konfigurasi QRIS gagal dimuat.");
      if (active) setConfigured(Boolean(body.configured));
    }).catch((error: unknown) => active && setMessage(error instanceof Error ? error.message : "Konfigurasi QRIS gagal dimuat."));
    return () => { active = false; };
  }, []);

  const upload = async () => {
    if (!file || reason.trim().length < 3 || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("reason", reason.trim());
      const response = await fetch("/api/admin/settings/payment-qris", { method: "POST", body: form });
      const body = await readJson(response);
      if (!response.ok) throw new Error((typeof body.error === "string" ? body.error : body.error?.message) ?? "Gambar QRIS gagal disimpan.");
      setConfigured(true);
      setFile(null);
      setReason("");
      setMessage("QRIS statis berhasil disimpan. Tagihan baru akan memakai QR panitia ini.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gambar QRIS gagal disimpan.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface p-5">
      <div><h2 className="font-semibold">QRIS statis panitia</h2><p className="text-sm text-ink-muted">Gambar disimpan secara privat. Pembayaran diperiksa manual oleh admin; unggah bukti tidak melunasi tagihan.</p></div>
      <p className="text-sm" role="status">{configured ? "Gambar QRIS sudah dikonfigurasi." : "Gambar QRIS belum dikonfigurasi; tagihan berbayar belum bisa dibuat."}</p>
      {configured && (
        // eslint-disable-next-line @next/next/no-img-element -- authenticated private image route must use the browser session directly.
        <img src="/api/payments/qris" alt="QRIS statis panitia" className="size-48 rounded-xl border border-line bg-white object-contain p-2" />
      )}
      <label className="flex flex-col gap-1 text-sm">Ganti gambar QRIS (JPEG/PNG/WebP, maks. 4 MB)
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <label className="flex flex-col gap-1 text-sm">Alasan perubahan (audit)
        <input className="h-11 rounded-xl border border-line bg-surface px-3" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} />
      </label>
      <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => void upload()} disabled={!file || reason.trim().length < 3 || busy} className="min-h-11 rounded-full bg-success px-5 font-semibold text-white disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan QRIS statis"}</button>{message && <p role="status" className="text-sm text-ink-muted">{message}</p>}</div>
    </section>
  );
}

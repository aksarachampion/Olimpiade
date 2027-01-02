"use client";

import { useEffect, useRef, useState } from "react";
import { AdminButton, AdminStat, ConfirmDialog, SidePanel, StatusPill } from "@/components/admin/kit";
import { readJson } from "@/lib/read-json";

type PaymentStatus = "PENDING" | "PROCESSING" | "PENDING_VERIFICATION" | "REJECTED" | "PAID" | "FAILED" | "EXPIRED" | "CANCELLED";
type PaymentRow = { canBulkConfirm: boolean; purpose: "REGISTRATION" | "SUBJECT_ADDON" | "EVALUATION_ACCESS"; itemNames: string[]; id: string; invoiceNumber: string; reference: string; amount: string; status: PaymentStatus; createdAt: string; expiresAt: string; paidAt: string | null; verificationMethod: string | null; proofUrl?: string | null; manualProofFileKey?: string | null; failureReason: string | null; registration: { id: string; fullNameSnapshot: string; schoolNameSnapshot: string; priceAmount: string; registrationType: "FREE" | "VIP"; educationLevel: { name: string; code: string } | null; user: { id: string; name: string; email: string }; competition: { name: string }; subjects: Array<{ competitionSubject: { subject: { name: string } } }> }; statusHistory: Array<{ status: PaymentStatus; previous: PaymentStatus | null; method: string | null; note: string | null; createdAt: string; actor: { name: string; email: string; role: string } | null }> };
const statuses: Record<PaymentStatus, string> = { PENDING: "Menunggu pembayaran", PROCESSING: "Diproses provider", PENDING_VERIFICATION: "Menunggu verifikasi", REJECTED: "Ditolak", PAID: "Lunas", FAILED: "Gagal", EXPIRED: "Kedaluwarsa", CANCELLED: "Dibatalkan" };
const money = (value: string | number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value));
const itemLabel = (row: PaymentRow) =>
  (row.purpose === "EVALUATION_ACCESS" ? "Akses evaluasi" : row.purpose === "SUBJECT_ADDON" ? "Tambah mapel" : row.registration.priceAmount === "0" ? "Pendaftaran" : "Pendaftaran VIP") +
  (row.itemNames.length ? ` · ${row.itemNames.join(", ")} (${row.itemNames.length} mapel)` : "");
const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value)) + " WIB" : "—";
function proofVersions(history: PaymentRow["statusHistory"]) {
  const versions = new Map<string, string>();
  for (const item of history) {
    try {
      const entry = JSON.parse(item.note ?? "null") as { action?: string; fileKey?: string; previousFileKey?: string; uploadedAt?: string } | null;
      if (entry?.action !== "PROOF_UPLOADED") continue;
      if (entry.previousFileKey) versions.set(entry.previousFileKey, item.createdAt);
      if (entry.fileKey) versions.set(entry.fileKey, entry.uploadedAt ?? item.createdAt);
    } catch { /* catatan riwayat lama bukan JSON */ }
  }
  return [...versions].map(([fileKey, at]) => ({ fileKey, at }));
}

export function PaymentReviewManager() {
  const [tab, setTab] = useState("ALL");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<PaymentRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  // Pilihan massal disimpan per transaksi (lintas halaman & filter). Hanya baris yang
  // canBulkConfirm (sesuai kriteria server) yang bisa dicentang; server tetap memvalidasi ulang.
  const [picks, setPicks] = useState<Map<string, PaymentRow>>(new Map());
  const [bulk, setBulk] = useState<{ mode: "ALL" | "SELECTED" } | null>(null);
  const [bulkEligible, setBulkEligible] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState("");
  const load = async (signal?: AbortSignal) => {
    const params = new URLSearchParams({ tab, page: String(page), pageSize: "25" });
    if (q.trim()) params.set("q", q.trim()); if (from) params.set("from", from); if (to) params.set("to", to);
    const response = await fetch(`/api/admin/payments?${params}`, { signal }); const body = await readJson<{ rows: PaymentRow[]; total: number; summary: Array<{ status: string; _count: { _all: number } }> }>(response);
    if (!response.ok) throw new Error(body.error?.message ?? "Transaksi gagal dimuat.");
    setRows(body.rows); setTotal(body.total); setCounts(Object.fromEntries(body.summary.map((item: { status: string; _count: { _all: number } }) => [item.status, item._count._all]))); setError("");
  };
  useEffect(() => {
    const controller = new AbortController(); const timer = window.setTimeout(() => setLoading(true), 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- API results synchronize this filtered admin table.
    load(controller.signal).catch((cause: unknown) => { if (cause instanceof Error && cause.name !== "AbortError") setError(cause.message); }).finally(() => setLoading(false));
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [tab, q, from, to, page]);
  const selectableRows = rows.filter((row) => row.canBulkConfirm);
  const allSelectableChecked = selectableRows.length > 0 && selectableRows.every((r) => picks.has(r.id));
  const pickedRows = [...picks.values()];
  const toggleRow = (row: PaymentRow) => setPicks((current) => {
    const next = new Map(current);
    if (next.has(row.id)) next.delete(row.id);
    else if (row.canBulkConfirm) next.set(row.id, row);
    return next;
  });
  /** Pilih/batalkan semua baris yang memenuhi syarat pada halaman yang sedang tampil. */
  const toggleAllRows = () => setPicks((current) => {
    const next = new Map(current);
    if (allSelectableChecked) selectableRows.forEach((r) => next.delete(r.id));
    else selectableRows.forEach((r) => next.set(r.id, r));
    return next;
  });

  /** Kelompok permintaan per jenis pendaftaran. SELECTED hanya membawa ID peserta yang dicentang. */
  const bulkGroups = (mode: "ALL" | "SELECTED"): Array<{ type: "VIP" | "FREE"; registrationIds?: string[] }> => {
    if (mode === "ALL") return [{ type: "VIP" }, { type: "FREE" }];
    return (["VIP", "FREE"] as const).flatMap((type) => {
      const registrationIds = [...new Set(pickedRows.filter((r) => r.registration.registrationType === type).map((r) => r.registration.id))];
      return registrationIds.length ? [{ type, registrationIds }] : [];
    });
  };

  /** Hitung dulu peserta yang memenuhi syarat lewat server (dryRun, tanpa mengubah data). */
  const openBulk = async (mode: "ALL" | "SELECTED") => {
    if (mode === "SELECTED" && picks.size === 0) return;
    setBulkEligible(null);
    setBulk({ mode });
    try {
      let total = 0;
      for (const group of bulkGroups(mode)) {
        const response = await fetch("/api/admin/registrations/bulk-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...group, dryRun: true }) });
        const body = await readJson<{ eligible: number }>(response);
        if (!response.ok) throw new Error(body.error?.message ?? "Jumlah peserta gagal dihitung.");
        total += body.eligible;
      }
      setBulkEligible(total);
    } catch (cause) {
      setBulk(null);
      setError(cause instanceof Error ? cause.message : "Jumlah peserta gagal dihitung.");
    }
  };

  /** Jalankan konfirmasi massal lewat service review yang sama dengan verifikasi satuan. */
  const runBulk = async () => {
    if (!bulk || busyRef.current) return;
    if (bulkEligible === 0) { setBulk(null); setError("Tidak ada peserta yang memenuhi syarat konfirmasi."); return; }
    busyRef.current = true; setBulkBusy(true); setError(""); setNotice("");
    let problem = "";
    try {
      let confirmed = 0; const failed: string[] = []; const skipped: string[] = [];
      for (const group of bulkGroups(bulk.mode)) {
        const response = await fetch("/api/admin/registrations/bulk-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(group) });
        const body = await readJson<{ confirmed: string[]; failed: Array<{ reason: string }>; skipped: Array<{ reason: string }> }>(response);
        if (!response.ok) throw new Error(body.error?.message ?? "Konfirmasi massal gagal.");
        confirmed += body.confirmed.length;
        failed.push(...body.failed.map((f: { reason: string }) => f.reason));
        skipped.push(...body.skipped.map((s: { reason: string }) => s.reason));
      }
      setPicks(new Map());
      setNotice(`${confirmed} peserta berhasil dikonfirmasi · ${failed.length} gagal diproses · ${skipped.length} dilewati${skipped.length ? " (tidak memenuhi syarat)" : ""}.`);
      if (failed.length) problem = `${failed.length} peserta gagal diproses: ${failed[0]}`;
    } catch (cause) {
      problem = cause instanceof Error ? cause.message : "Konfirmasi massal gagal.";
    } finally {
      busyRef.current = false;
      setBulkBusy(false);
      setBulk(null);
      // load() membersihkan pesan error; pesan hasil proses ditampilkan setelah data dimuat ulang.
      void load()
        .catch((cause: unknown) => { problem ||= cause instanceof Error ? cause.message : "Data transaksi gagal dimuat ulang."; })
        .finally(() => { if (problem) setError(problem); });
    }
  };

  const open = async (row: PaymentRow) => {
    try { const response = await fetch(`/api/admin/payments/${row.id}`); const body = await readJson<{ payment: PaymentRow }>(response); if (!response.ok) throw new Error(body.error?.message ?? "Detail transaksi gagal dimuat."); setSelected(body.payment); setNote(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Detail transaksi gagal dimuat."); }
  };
  const review = async (decision: "APPROVE" | "REJECT") => {
    if (!selected) return; if (decision === "REJECT" && note.trim().length < 5) { setError("Alasan penolakan minimal 5 karakter."); return; }
    setBusy(true); setError("");
    try { const response = await fetch(`/api/admin/payments/${selected.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, ...(note.trim() ? { note: note.trim() } : {}) }) }); const body = await readJson<{ status?: string; reason?: string }>(response); if (!response.ok) throw new Error(body.error?.message ?? "Review gagal disimpan."); setSelected(null); await load(); if (body.status === "ANOMALY") setError(`Pembayaran tidak dilunasi: ${body.reason}`); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Review gagal disimpan."); } finally { setBusy(false); }
  };

  return <div className="flex flex-col gap-5">
    {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-3"><AdminStat label="Transaksi tampil" value={total} icon="card" tone="blue" /><AdminStat label="Menunggu review bukti" value={counts.PENDING_VERIFICATION ?? 0} icon="clock" tone="navy" /><AdminStat label="Total transaksi lunas" value={counts.PAID ?? 0} icon="check" tone="green" /></div>
    <section className="flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap gap-2">{[["ALL", "Semua"], ["WAITING", "Menunggu"], ["PAID", "Lunas"], ["FAILED", "Ditolak / gagal"], ["ANOMALY", "Anomali"], ["CANCELLED", "Dibatalkan"]].map(([value, label]) => <button key={value} onClick={() => { setTab(value); setPage(1); }} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${tab === value ? "bg-brand-navy text-white" : "border border-line bg-surface text-ink"}`}>{label}</button>)}</div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Cari nama, email, invoice, atau referensi<input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Dari tanggal<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Sampai tanggal<input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label></div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-muted" aria-live="polite">{picks.size} peserta dipilih</span>
        {picks.size > 0 && <AdminButton disabled={bulkBusy} onClick={() => void openBulk("SELECTED")}>Konfirmasi Peserta Terpilih</AdminButton>}
        {picks.size > 0 && <AdminButton variant="secondary" disabled={bulkBusy} onClick={() => setPicks(new Map())}>Batalkan pilihan</AdminButton>}
        <AdminButton variant="primary" disabled={bulkBusy} onClick={() => void openBulk("ALL")}>Konfirmasi Semua</AdminButton>
      </div>
      {notice && <p role="status" className="rounded-xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">{notice}</p>}
      <div className="overflow-x-auto rounded-2xl border border-line-soft"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-canvas text-xs text-ink-muted"><tr><th className="px-4 py-3"><input type="checkbox" aria-label="Pilih semua transaksi yang menunggu verifikasi" className="size-4 accent-brand-blue" checked={allSelectableChecked} disabled={selectableRows.length === 0} onChange={toggleAllRows} /></th><th className="px-4 py-3">Pembeli / transaksi</th><th className="px-4 py-3">Item</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Waktu</th><th className="px-4 py-3">Aksi</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id} className="border-t border-line-soft"><td className="px-4 py-3"><input type="checkbox" className="size-4 accent-brand-blue" aria-label={`Pilih ${row.registration.user.name || row.registration.fullNameSnapshot}`} title={row.canBulkConfirm ? "" : "Hanya bukti pendaftaran yang menunggu verifikasi dan memenuhi syarat yang bisa dikonfirmasi"} disabled={!row.canBulkConfirm} checked={picks.has(row.id)} onChange={() => toggleRow(row)} /></td><td className="px-4 py-3"><div className="font-semibold">{row.registration.user.name || row.registration.fullNameSnapshot}</div><div className="text-xs text-ink-muted">{row.registration.user.email}</div><div className="font-mono text-[11px] text-ink-muted">{row.invoiceNumber}</div></td><td className="px-4 py-3"><div>{row.registration.competition.name}</div><div className="text-xs text-ink-muted">{itemLabel(row)}</div></td><td className="px-4 py-3 font-semibold">{money(row.amount)}</td><td className="px-4 py-3"><StatusPill status={row.status} label={statuses[row.status]} /></td><td className="px-4 py-3 text-xs text-ink-muted">{dateTime(row.createdAt)}</td><td className="px-4 py-3"><AdminButton variant="secondary" onClick={() => void open(row)}>Detail</AdminButton></td></tr>)}</tbody></table>{!loading && rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink-muted">Tidak ada transaksi pada filter ini.</p>}{loading && <p className="px-4 py-4 text-sm text-ink-muted">Memuat transaksi…</p>}</div>
      <div className="flex items-center justify-between text-sm text-ink-muted"><span>{total} transaksi · halaman {page} dari {Math.max(1, Math.ceil(total / 25))}</span><div className="flex gap-2"><AdminButton disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</AdminButton><AdminButton disabled={page * 25 >= total} onClick={() => setPage((p) => p + 1)}>Berikutnya</AdminButton></div></div>
    </section>
    <SidePanel open={!!selected} onClose={() => setSelected(null)} title={selected?.invoiceNumber ?? "Detail pembayaran"} subtitle={selected ? `${selected.registration.user.name} · ${selected.registration.user.email}` : undefined} wide footer={selected?.status === "PENDING_VERIFICATION" ? <><AdminButton variant="danger" disabled={busy} onClick={() => void review("REJECT")}>Tolak</AdminButton><AdminButton variant="primary" disabled={busy} onClick={() => void review("APPROVE")}>Setujui & tandai lunas</AdminButton></> : undefined}>
      {selected && <div className="flex flex-col gap-5"><div className="grid gap-2 rounded-2xl bg-canvas p-4 text-sm sm:grid-cols-2"><p>Pembeli: <b>{selected.registration.user.name}</b></p><p>Email: {selected.registration.user.email}</p><p>Jenjang: {selected.registration.educationLevel?.name ?? "Belum diatur"}</p><p>Paket: <b>{selected.registration.registrationType === "VIP" ? "VIP" : "Gratis"}</b></p><p>ID transaksi: <span className="font-mono">{selected.id}</span></p><p>Event: {selected.registration.competition.name}</p><div className="sm:col-span-2"><p className="font-semibold">Rincian mata pelajaran</p><p className="mt-1">{selected.registration.subjects.map((item) => item.competitionSubject.subject.name).join(", ") || "Tidak ada mapel"}</p><p className="mt-1">{itemLabel(selected)}</p><p className="text-xs text-ink-muted">{selected.purpose === "SUBJECT_ADDON" ? "Mapel di atas aktif otomatis setelah tagihan ini lunas." : "VIP: Rp35.000 untuk 5 mapel, Gratis: lima mapel pertama Rp0."}</p></div><p>Total: <b>{money(selected.amount)}</b></p><p>Status: {statuses[selected.status]}</p><p>Metode konfirmasi: {selected.verificationMethod ?? "Menunggu"}</p><p>Waktu dibuat: {dateTime(selected.createdAt)}</p><p>Waktu lunas: {dateTime(selected.paidAt)}</p><p>Referensi: <span className="font-mono">{selected.reference}</span></p>{selected.failureReason && <p className="text-danger">Catatan: {selected.failureReason}</p>}</div>{selected.proofUrl && <div><h3 className="mb-2 font-semibold">Bukti pembayaran terbaru</h3><a href={selected.proofUrl} target="_blank" rel="noreferrer"><img src={selected.proofUrl} alt="Bukti pembayaran peserta" className="max-h-[520px] max-w-full rounded-2xl border border-line object-contain" /></a></div>}{proofVersions(selected.statusHistory).length > 0 && <div className="flex flex-col gap-2"><h3 className="font-semibold">Riwayat file bukti</h3>{proofVersions(selected.statusHistory).map(({ fileKey, at }) => <a key={fileKey} href={`/api/payments/${selected.id}/proof?fileKey=${encodeURIComponent(fileKey)}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-blue-deep underline">Buka bukti · {dateTime(at)}</a>)}</div>}{selected.status === "PENDING_VERIFICATION" && <label className="flex flex-col gap-1.5 text-sm font-semibold">Catatan review / alasan penolakan<textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="rounded-xl border border-line bg-surface p-3 text-sm font-normal text-ink" placeholder="Alasan wajib jika menolak" /></label>}<div className="flex flex-col gap-2 border-t border-line-soft pt-4"><h3 className="font-semibold">Riwayat transaksi</h3>{selected.statusHistory.map((item, index) => <div key={`${item.status}-${item.createdAt}-${index}`} className="rounded-xl bg-canvas p-3 text-xs"><div className="flex justify-between gap-2"><b>{item.previous ? `${statuses[item.previous]} → ` : ""}{statuses[item.status]}</b><time className="text-ink-muted">{dateTime(item.createdAt)}</time></div><p className="mt-1 text-ink-muted">{item.actor?.name ?? "Sistem / provider"}{item.method ? ` · ${item.method}` : ""}</p>{item.note?.includes('"action":"PROOF_UPLOADED"') ? <p className="mt-1">Bukti pembayaran diunggah.</p> : item.note && <p className="mt-1">{item.note}</p>}</div>)}</div></div>}
    </SidePanel>
    <ConfirmDialog
      open={!!bulk}
      onClose={() => { if (!bulkBusy) setBulk(null); }}
      title={bulk?.mode === "SELECTED" ? "Konfirmasi peserta terpilih?" : "Konfirmasi semua peserta?"}
      text={bulkEligible === null
        ? "Menghitung peserta yang memenuhi syarat…"
        : bulk?.mode === "SELECTED"
          ? `${bulkEligible} dari ${picks.size} peserta terpilih memenuhi syarat dan akan dikonfirmasi. Peserta lain dilewati dan alasannya ditampilkan setelah proses selesai.`
          : bulkEligible === 0
            ? "Tidak ada peserta yang memenuhi syarat konfirmasi saat ini."
            : `${bulkEligible} peserta akan dikonfirmasi. Hanya peserta yang bukti pembayarannya menunggu verifikasi yang dikonfirmasi; peserta lain dilewati dan alasannya ditampilkan setelah proses selesai.`}
      confirmLabel={bulkBusy ? "Memproses…" : "Ya, konfirmasi"}
      onConfirm={() => void runBulk()}
    />
  </div>;
}

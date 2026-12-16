"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { readJson } from "@/lib/read-json";

type Submission = { id: string; title: string; sortOrder: number; minFiles: number; fileCount: number; valueText: string | null; status: "SUBMITTED" | "APPROVED" | "REJECTED"; reviewNote: string | null; reviewedAt: string | null };
type Row = {
  id: string; type: "FREE" | "VIP"; status: string; name: string; email: string; whatsapp: string | null;
  school: string; educationLevel: string; competitionId: string; competitionName: string; subjects: string[];
  subjectCount: number; submittedAt: string | null; priceAmount: string; submissions: Submission[];
  payment: null | { id: string; reference: string; invoiceNumber: string; amount: string; status: string; submittedAt: string | null; proofUrl: string };
};
type Kind = "FREE" | "VIP";
const button = "inline-flex min-h-10 items-center justify-center rounded-xl px-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const dateText = (date?: string | null) => date ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date)) : "Belum disubmit";

export function RegistrationReviewManager() {
  const [kind, setKind] = useState<Kind>("FREE");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewNote, setReviewNote] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ type: kind });
      if (query.trim()) params.set("q", query.trim());
      const response = await fetch(`/api/admin/registrations?${params}`, { cache: "no-store" });
      const body = await readJson<{ rows: Row[]; total: number; pendingCount: number; truncated: boolean }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Antrean verifikasi gagal dimuat.");
      setRows(body.rows); setTotal(body.total); setPendingCount(body.pendingCount); setTruncated(body.truncated);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Antrean verifikasi gagal dimuat."); }
    finally { setLoading(false); }
  }, [kind, query]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const decideEvidence = async (row: Row, submission: Submission, decision: "APPROVE" | "REJECT") => {
    let note = reviewNote[submission.id]?.trim() ?? "";
    if (decision === "REJECT" && note.length < 5) {
      note = window.prompt("Alasan penolakan (minimal 5 karakter):", "")?.trim() ?? "";
      if (note.length < 5) return;
    }
    setBusy(submission.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/evidences/${submission.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, ...(note ? { note } : {}) }) });
      const body = await readJson(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Review bukti gagal disimpan.");
      setMessage(decision === "APPROVE" ? `Bukti ${submission.title} disetujui.` : `Bukti ${submission.title} ditolak.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Review bukti gagal disimpan."); }
    finally { setBusy(""); }
  };

  const decidePayment = async (row: Row, decision: "APPROVE" | "REJECT") => {
    if (!row.payment) return;
    let note = reviewNote[row.payment.id]?.trim() ?? "";
    if (decision === "REJECT" && note.length < 5) {
      note = window.prompt("Alasan penolakan (minimal 5 karakter):", "")?.trim() ?? "";
      if (note.length < 5) return;
    }
    setBusy(row.payment.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/payments/${row.payment.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, ...(note ? { note } : {}) }) });
      const body = await readJson(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Verifikasi pembayaran gagal.");
      setMessage(decision === "APPROVE" ? `Pembayaran ${row.payment.reference} disetujui dan benefit diberikan satu kali.` : `Pembayaran ${row.payment.reference} ditolak.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Verifikasi pembayaran gagal."); }
    finally { setBusy(""); }
  };

  const confirmAll = async () => {
    if (!pendingCount || !window.confirm(`Anda akan mengonfirmasi ${pendingCount} peserta ${kind === "FREE" ? "Gratis" : "VIP"} yang sedang menunggu verifikasi. Lanjutkan?`)) return;
    const note = kind === "VIP" ? window.prompt("Catatan verifikasi pembayaran (opsional):", "Bukti QRIS diperiksa dan disetujui.") ?? "" : "Dikonfirmasi massal setelah bukti diperiksa";
    setBusy("bulk"); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/registrations/bulk-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: kind, note }) });
      const body = await readJson<{ confirmed: string[]; failed: Array<{ reason: string }>; processed: number }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Konfirmasi massal gagal.");
      setMessage(`Hasil konfirmasi semua: ${body.confirmed.length} berhasil, ${body.failed.length} gagal dari ${body.processed} peserta.`);
      if (body.failed.length) setError(body.failed.slice(0, 3).map((item: { reason: string }) => item.reason).join(" · "));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Konfirmasi massal gagal."); }
    finally { setBusy(""); }
  };

  return <div className="flex flex-col gap-5">
    <PageHeader title="Verifikasi Pendaftaran" subtitle="Antrean nyata dari database. Gratis dan VIP ditinjau pada tab terpisah." showBack={false} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex gap-2" role="tablist" aria-label="Jenis verifikasi">
        {(["FREE", "VIP"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={kind === item} onClick={() => setKind(item)} className={`${button} ${kind === item ? "bg-brand-navy text-white dark:bg-brand-blue" : "border border-line bg-surface text-ink-muted"}`}>{item === "FREE" ? "Verifikasi Gratis" : "Verifikasi VIP"}</button>)}
      </div>
      <button type="button" onClick={() => void confirmAll()} disabled={!pendingCount || loading || busy !== ""} className={`${button} bg-brand-blue text-white`}>Konfirmasi semua ({pendingCount})</button>
    </div>
    <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted sm:max-w-md">Cari peserta
      <input className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nama, email, atau ID pendaftaran" />
    </label>
    {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-sm text-success">{message}</p>}
      {query.trim() && <p className="text-xs text-ink-muted">Menampilkan {rows.length} dari {total} hasil cocok.</p>}
      {truncated && <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">Daftar dibatasi 500 baris. Gunakan pencarian untuk menyaring antrean.</p>}
    <section className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-3 sm:p-5">
      {loading ? <p className="py-8 text-center text-sm text-ink-muted">Memuat antrean…</p> : rows.length === 0 ? <p className="py-8 text-center text-sm text-ink-muted">Belum ada peserta yang menunggu verifikasi {kind === "FREE" ? "Gratis" : "VIP"}.</p> : rows.map((row) => <article key={row.id} className="rounded-2xl border border-line p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1"><h2 className="font-bold">{row.name}</h2><p className="break-all text-xs text-ink-muted">{row.email} · {row.whatsapp ?? "WhatsApp belum tersedia"}</p><p className="mt-1 text-sm">{row.competitionName} · {row.educationLevel} · {row.school}</p><p className="mt-1 text-xs text-ink-muted">{row.subjectCount} mapel: {row.subjects.join(", ") || "—"} · Dikirim {dateText(kind === "VIP" ? row.payment?.submittedAt : row.submittedAt)}</p><p className="mt-1 text-xs text-ink-muted">ID {row.id}</p></div>
          {row.payment && <div className="flex flex-wrap items-center gap-2 lg:max-w-sm"><span className="font-bold">Rp{Number(row.payment.amount).toLocaleString("id-ID")}</span><span className="text-xs text-ink-muted">{row.payment.reference}</span><a href={row.payment.proofUrl} target="_blank" rel="noreferrer" className={`${button} border border-line`}>Buka bukti pembayaran</a></div>}
        </div>
        {kind === "FREE" ? <div className="mt-4 grid gap-3 md:grid-cols-2">{row.submissions.map((submission) => <div key={submission.id} className="rounded-xl bg-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">{submission.sortOrder}. {submission.title}</span><span className="text-xs text-ink-muted">{submission.status} · {submission.fileCount}/{submission.minFiles} bukti</span></div>
          {submission.sortOrder === 1 && <p className="mt-1 text-xs text-ink-muted">Instagram: {submission.valueText || "Username belum diisi"}</p>}
          {submission.reviewNote && <p className="mt-1 text-xs text-danger">Catatan: {submission.reviewNote}</p>}
          {submission.fileCount > 0 && <div className="mt-2 flex flex-wrap gap-2">{Array.from({ length: submission.fileCount }, (_, index) => <a key={index} href={`/api/evidences/${submission.id}/file?index=${index}`} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-lg border border-line"><img src={`/api/evidences/${submission.id}/file?index=${index}`} alt={`Bukti ${submission.title} ${index + 1}`} className="size-full object-cover" /></a>)}</div>}
          {submission.status === "SUBMITTED" && <div className="mt-3 flex flex-wrap items-center gap-2"><input className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-xs" placeholder="Alasan jika ditolak" value={reviewNote[submission.id] ?? ""} onChange={(event) => setReviewNote((notes) => ({ ...notes, [submission.id]: event.target.value }))} /><button type="button" disabled={busy !== ""} className={`${button} bg-success text-white`} onClick={() => void decideEvidence(row, submission, "APPROVE")}>Setujui</button><button type="button" disabled={busy !== ""} className={`${button} bg-danger text-white`} onClick={() => void decideEvidence(row, submission, "REJECT")}>Tolak</button></div>}
        </div>)}</div> : null}
        {row.payment && <div className="mt-3 flex flex-wrap items-center gap-2"><input className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-2 text-xs" placeholder="Alasan jika ditolak" value={reviewNote[row.payment.id] ?? ""} onChange={(event) => setReviewNote((notes) => ({ ...notes, [row.payment!.id]: event.target.value }))} /><button type="button" disabled={busy !== ""} className={`${button} bg-success text-white`} onClick={() => void decidePayment(row, "APPROVE")}>Konfirmasi pembayaran</button><button type="button" disabled={busy !== ""} className={`${button} bg-danger text-white`} onClick={() => void decidePayment(row, "REJECT")}>Tolak pembayaran</button></div>}
      </article>)}
    </section>
  </div>;
}

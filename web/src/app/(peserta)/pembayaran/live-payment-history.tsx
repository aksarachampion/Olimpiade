"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Note } from "@/components/ui/primitives";
import { formatRupiah } from "@/lib/sample/event";
import { prepareProofFile } from "@/lib/payment-proof";

type Payment = { id: string; invoiceNumber: string; reference: string; purpose: string; amount: string; status: string; expiresAt: string; paidAt: string | null; qrPayload: string | null; createdAt: string; hasProof: boolean; hasUploadedProof: boolean; failureReason: string | null; proofUrl: string | null; expiryCase: { status: string; reviewNote: string | null; proofUploadedAt: string | null } | null; registration: { id: string; competition: { name: string } } };
type Registration = { id: string; amount: string; competition: { name: string } };
type ProofValidity = "checking" | "valid" | "invalid";
class ProofError extends Error {
  constructor(message: string, readonly code: string | undefined, readonly httpStatus: number) {
    super(message);
  }
}
const labels: Record<string, string> = { PENDING: "Menunggu pembayaran", PROCESSING: "Diproses provider", PENDING_VERIFICATION: "Menunggu verifikasi", REJECTED: "Bukti ditolak", PAID: "Lunas", FAILED: "Gagal", EXPIRED: "Tagihan Kedaluwarsa", CANCELLED: "Dibatalkan" };
/** Status yang ditampilkan: tagihan PENDING yang sudah lewat batas waktu dianggap kedaluwarsa walau database belum diperbarui. */
const displayStatus = (payment: Payment) => ((payment.status === "PENDING" || payment.status === "PROCESSING") && new Date(payment.expiresAt) <= new Date() ? "EXPIRED" : payment.status);
const formatDate = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value)) + " WIB";

export function LivePaymentHistory() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [validFiles, setValidFiles] = useState<Record<string, ProofValidity | undefined>>({});
  const [proofMessages, setProofMessages] = useState<Record<string, string | undefined>>({});
  const [uploadKeys, setUploadKeys] = useState<Record<string, string | undefined>>({});
  const [lateOpen, setLateOpen] = useState<Record<string, boolean | undefined>>({});
  const [notice, setNotice] = useState("");
  const selectedFiles = useRef<Record<string, File | undefined>>({});
  const pickedFor = useRef<Record<string, File | undefined>>({});

  const load = async () => {
    const response = await fetch("/api/payments");
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message ?? "Riwayat pembayaran gagal dimuat.");
    setPayments(body.payments);
    setRegistrations(body.registrations);
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async API results synchronize this mounted history view.
    load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Riwayat pembayaran gagal dimuat.")).finally(() => setLoading(false));
  }, []);
  // Muat ulang berkala supaya tampilan batas waktu tidak tertinggal ketika halaman dibiarkan terbuka.
  useEffect(() => {
    const timer = window.setInterval(() => { void load().catch(() => undefined); }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const create = async (registrationId: string) => {
    setBusy(registrationId); setError("");
    try {
      const response = await fetch("/api/payments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ registrationId, idempotencyKey: crypto.randomUUID() }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Tagihan QRIS gagal dibuat.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Tagihan gagal dibuat."); }
    finally { setBusy(""); }
  };

  const recheck = async (id: string) => {
    setBusy(id); setError("");
    try {
      // QRIS statis tidak memiliki inquiry provider. Muat status yang sudah direview admin.
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Status gagal diperiksa."); }
    finally { setBusy(""); }
  };

  const selectProof = (paymentId: string, picked: File | undefined) => {
    selectedFiles.current[paymentId] = undefined;
    setFiles((current) => ({ ...current, [paymentId]: undefined }));
    setUploadKeys((current) => ({ ...current, [paymentId]: undefined }));
    setProofMessages((current) => ({ ...current, [paymentId]: undefined }));
    setValidFiles((current) => ({ ...current, [paymentId]: picked ? "checking" : undefined }));
    pickedFor.current[paymentId] = picked;
    if (!picked) return;
    void prepareProofFile(picked).then(({ file, error }) => {
      if (pickedFor.current[paymentId] !== picked) return;
      if (!file) {
        setValidFiles((current) => ({ ...current, [paymentId]: "invalid" }));
        setProofMessages((current) => ({ ...current, [paymentId]: error }));
        return;
      }
      selectedFiles.current[paymentId] = file;
      setFiles((current) => ({ ...current, [paymentId]: file }));
      setUploadKeys((current) => ({ ...current, [paymentId]: crypto.randomUUID() }));
      setValidFiles((current) => ({ ...current, [paymentId]: "valid" }));
      if (file !== picked) setProofMessages((current) => ({ ...current, [paymentId]: "Ukuran gambar diperkecil otomatis agar di bawah 4 MB." }));
    });
  };

  const submitProof = async (payment: Payment) => {
    const file = files[payment.id];
    if (!file || validFiles[payment.id] !== "valid") {
      setError("Pilih bukti pembayaran berupa gambar JPG, PNG, atau WebP (maks. 4 MB) terlebih dahulu.");
      return;
    }
    setBusy(payment.id); setError("");
    try {
      const uploadForm = new FormData(); uploadForm.set("intent", "UPLOAD"); uploadForm.set("file", file);
      uploadForm.set("idempotencyKey", uploadKeys[payment.id] ?? crypto.randomUUID());
      const uploadResponse = await fetch(`/api/payments/${payment.id}/proof`, { method: "POST", body: uploadForm });
      const uploadBody = await uploadResponse.json();
      if (!uploadResponse.ok) throw new ProofError(uploadBody.error?.message ?? "Bukti gagal diunggah.", uploadBody.error?.code, uploadResponse.status);

      const submitForm = new FormData(); submitForm.set("intent", "SUBMIT");
      const submitResponse = await fetch(`/api/payments/${payment.id}/proof`, { method: "POST", body: submitForm });
      const submitBody = await submitResponse.json();
      if (!submitResponse.ok) throw new ProofError(submitBody.error?.message ?? "Bukti gagal disubmit.", submitBody.error?.code, submitResponse.status);

      selectedFiles.current[payment.id] = undefined;
      setFiles((current) => ({ ...current, [payment.id]: undefined }));
      setValidFiles((current) => ({ ...current, [payment.id]: undefined }));
      setUploadKeys((current) => ({ ...current, [payment.id]: undefined }));
      await load();
    } catch (cause) {
      // Pesan dari server sudah menjelaskan alasannya (kedaluwarsa, sudah dikirim, dll). Muat ulang status terkini.
      if (cause instanceof ProofError) console.warn("[payment-proof] ditolak server", { code: cause.code, httpStatus: cause.httpStatus });
      setError(cause instanceof Error ? cause.message : "Bukti gagal dikirim.");
      void load().catch(() => undefined);
    }
    finally { setBusy(""); }
  };

  /** Laporan "sudah bayar" untuk tagihan kedaluwarsa. Hanya masuk antrean admin; tidak mengubah status menjadi lunas. */
  const submitLate = async (payment: Payment) => {
    const key = `late:${payment.id}`;
    const file = files[key];
    if (!file || validFiles[key] !== "valid") {
      setError("Pilih bukti pembayaran berupa gambar JPG, PNG, atau WebP (maks. 4 MB) terlebih dahulu.");
      return;
    }
    setBusy(key); setError(""); setNotice("");
    try {
      const form = new FormData(); form.set("file", file); form.set("idempotencyKey", uploadKeys[key] ?? crypto.randomUUID());
      const response = await fetch(`/api/payments/${payment.id}/late-proof`, { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new ProofError(body.error?.message ?? "Laporan gagal dikirim.", body.error?.code, response.status);
      selectedFiles.current[key] = undefined;
      setFiles((current) => ({ ...current, [key]: undefined }));
      setValidFiles((current) => ({ ...current, [key]: undefined }));
      setUploadKeys((current) => ({ ...current, [key]: undefined }));
      setLateOpen((current) => ({ ...current, [payment.id]: false }));
      setNotice(body.message ?? "Laporan pembayaran terkirim.");
      await load();
    } catch (cause) {
      if (cause instanceof ProofError) console.warn("[late-proof] ditolak server", { code: cause.code, httpStatus: cause.httpStatus });
      setError(cause instanceof Error ? cause.message : "Laporan gagal dikirim.");
      void load().catch(() => undefined);
    }
    finally { setBusy(""); }
  };

  return <div className="flex flex-col gap-5">
    {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-canvas px-4 py-3 text-sm">{notice}</p>}
    {registrations.length > 0 && <Card className="flex flex-col gap-3"><div><h2 className="font-bold">Tagihan VIP</h2><p className="text-sm text-ink-muted">Buat tagihan QRIS dari pendaftaran VIP yang menunggu pembayaran.</p></div>{registrations.map((registration) => <div key={registration.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-canvas p-4"><div><p className="font-semibold">{registration.competition.name}</p><p className="text-sm text-ink-muted">{formatRupiah(Number(registration.amount))}</p></div><Button variant="blue" disabled={!!busy} onClick={() => void create(registration.id)}>{busy === registration.id ? "Membuat…" : "Buat tagihan QRIS"}</Button></div>)}</Card>}
    <Card as="section" className="flex flex-col gap-3">
      <h2 className="text-[17px] font-bold">Riwayat pembayaran</h2>
      {loading && <p className="py-6 text-center text-sm text-ink-muted">Memuat transaksi…</p>}
      {!loading && payments.length === 0 && <p className="py-6 text-center text-sm text-ink-muted">Belum ada transaksi.</p>}
      {payments.map((payment) => <article key={payment.id} className="flex flex-col gap-4 border-t border-line-soft py-4 first:border-t-0">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">{payment.purpose === "SUBJECT_ADDON" ? "Tambah mapel" : "Pendaftaran VIP"} · {payment.registration.competition.name}</p><p className="font-mono text-[11px] text-ink-muted">{payment.invoiceNumber}</p><p className="text-xs text-ink-muted">{formatDate(payment.createdAt)} · QRIS</p></div><div className="text-right"><p className="font-bold">{formatRupiah(Number(payment.amount))}</p><Badge tone={displayStatus(payment) === "PAID" ? "green" : ["REJECTED", "FAILED", "EXPIRED"].includes(displayStatus(payment)) ? "red" : "amber"}>{labels[displayStatus(payment)] ?? payment.status}</Badge></div></div>
        {payment.failureReason && !payment.failureReason.startsWith("ANOMALI") && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{payment.failureReason}</p>}
        {payment.qrPayload && payment.status !== "PAID" && <div className="flex flex-col gap-2 rounded-2xl bg-canvas p-4"><p className="text-sm font-semibold">Instruksi QRIS</p>{payment.qrPayload.startsWith("data:image/") || payment.qrPayload.startsWith("https://") || payment.qrPayload.startsWith("/api/payments/qris") ? <img src={payment.qrPayload} alt="Kode QR pembayaran" className="size-48 rounded-xl bg-white object-contain p-2" /> : <p className="break-all rounded-xl bg-surface p-3 font-mono text-xs">{payment.qrPayload}</p>}<p className="text-xs text-ink-muted">Bayar sesuai nominal tagihan. Setelah itu unggah bukti dan tunggu persetujuan admin; QRIS dan unggahan bukti tidak otomatis melunasi transaksi.</p></div>}
        {payment.proofUrl && <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-blue-deep underline">Lihat bukti yang dikirim</a>}
        {payment.status === "REJECTED" && <p className="text-sm text-danger">Bukti ditolak. Unggah ulang bukti yang jelas dan sesuai transaksi.</p>}
        {(payment.status === "PENDING" || payment.status === "PROCESSING") && <Button variant="outline" disabled={!!busy} onClick={() => void recheck(payment.id)}>{busy === payment.id ? "Memuat…" : "Perbarui status"}</Button>}
        {(payment.status === "PENDING" || payment.status === "PROCESSING" || payment.status === "REJECTED") && (payment.status === "REJECTED" || new Date(payment.expiresAt) > new Date()) && <div className="flex flex-wrap items-end gap-3"><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Bukti pembayaran (JPG, PNG, WebP · maks. 4 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => selectProof(payment.id, event.target.files?.[0])} /></label><Button variant="blue" disabled={!!busy || validFiles[payment.id] !== "valid"} onClick={() => void submitProof(payment)}>{busy === payment.id ? "Mengirim…" : "Submit Bukti Pembayaran"}</Button>{validFiles[payment.id] === "checking" && <span className="text-xs text-ink-muted">Memeriksa gambar…</span>}{validFiles[payment.id] === "valid" && <span className="text-xs text-ink-muted">Siap dikirim{proofMessages[payment.id] ? ` · ${proofMessages[payment.id]}` : ""}</span>}{validFiles[payment.id] === "invalid" && <span role="alert" className="text-xs text-danger">{proofMessages[payment.id] ?? "File tidak valid."}</span>}</div>}
        {displayStatus(payment) === "EXPIRED" && <Note tone="warning" className="flex flex-col gap-3">
          <p>Batas waktu tagihan ini sudah habis, sehingga bukti tidak dapat dikirim untuk tagihan ini. Tagihan lama tetap tersimpan di riwayat. Untuk membayar, buat tagihan QRIS baru dengan nominal terbaru.</p>
          {payment.expiryCase?.status === "AWAITING_REVIEW" && <p className="font-semibold">Laporan sudah bayar untuk tagihan ini{payment.expiryCase.proofUploadedAt ? ` (dikirim ${formatDate(payment.expiryCase.proofUploadedAt)})` : ""} sedang menunggu keputusan admin. Pendaftaranmu belum aktif sampai admin menyetujui.</p>}
          {payment.expiryCase?.status === "REJECTED" && <p className="font-semibold text-danger">Laporan sudah bayar ditolak{payment.expiryCase.reviewNote ? `: ${payment.expiryCase.reviewNote}` : "."} Kamu dapat mengunggah ulang bukti yang benar.</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="blue" disabled={!!busy} onClick={() => void create(payment.registration.id)}>{busy === payment.registration.id ? "Membuat tagihan…" : "Buat Tagihan QRIS Baru"}</Button>
            {payment.purpose === "REGISTRATION" && payment.expiryCase?.status !== "AWAITING_REVIEW" && <Button variant="outline" disabled={!!busy} onClick={() => setLateOpen((current) => ({ ...current, [payment.id]: !current[payment.id] }))}>Saya Sudah Membayar Tagihan Ini</Button>}
          </div>
          {lateOpen[payment.id] && payment.expiryCase?.status !== "AWAITING_REVIEW" && <div className="flex flex-wrap items-end gap-3 rounded-xl bg-surface p-3">
            <p className="w-full text-xs text-ink-muted">Unggah bukti transfer untuk tagihan {payment.invoiceNumber} dengan nominal {formatRupiah(Number(payment.amount))}. Admin akan memeriksanya sebelum pendaftaran diaktifkan.</p>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Bukti pembayaran (JPG, PNG, WebP · maks. 4 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => selectProof(`late:${payment.id}`, event.target.files?.[0])} /></label>
            <Button variant="blue" disabled={!!busy || validFiles[`late:${payment.id}`] !== "valid"} onClick={() => void submitLate(payment)}>{busy === `late:${payment.id}` ? "Mengirim…" : "Kirim Laporan Pembayaran"}</Button>
            {validFiles[`late:${payment.id}`] === "checking" && <span className="text-xs text-ink-muted">Memeriksa gambar…</span>}
            {validFiles[`late:${payment.id}`] === "valid" && <span className="text-xs text-ink-muted">Siap dikirim{proofMessages[`late:${payment.id}`] ? ` · ${proofMessages[`late:${payment.id}`]}` : ""}</span>}
            {validFiles[`late:${payment.id}`] === "invalid" && <span role="alert" className="text-xs text-danger">{proofMessages[`late:${payment.id}`] ?? "File tidak valid."}</span>}
          </div>}
        </Note>}
        {payment.hasUploadedProof && payment.status !== "PENDING_VERIFICATION" && payment.status !== "PAID" && <Note tone="warning">Bukti sudah diunggah, tetapi status belum berubah. Submit bukti untuk mengirimkannya ke verifikasi panitia.</Note>}
        {payment.status === "PENDING_VERIFICATION" && <Note tone="warning">Bukti terkirim dan menunggu verifikasi panitia. Ini belum berarti pembayaran lunas.</Note>}
      </article>)}
    </Card>
  </div>;
}

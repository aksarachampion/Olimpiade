"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge, Button, Card, Note, cx, type BadgeTone } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { FilePicker } from "@/components/ui/file-picker";
import { formatRupiah } from "@/lib/sample/event";
import { prepareProofFile } from "@/lib/payment-proof";
import { readJson } from "@/lib/read-json";
import { StaticQrisImage } from "@/components/payments/static-qris";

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
const statusTone = (status: string): BadgeTone => (status === "PAID" ? "green" : ["REJECTED", "FAILED", "EXPIRED"].includes(status) ? "red" : status === "CANCELLED" ? "gray" : "amber");
const formatDate = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value)) + " WIB";
const isQrImage = (payload: string) => payload.startsWith("data:image/") || payload.startsWith("https://") || payload.startsWith("/api/payments/qris");
const PROOF_HINT = "Tangkapan layar atau foto bukti transfer · JPG, PNG, WebP · maks. 4 MB";

function Section({ title, icon, children, className }: { title: string; icon: Parameters<typeof Icon>[0]["name"]; children: ReactNode; className?: string }) {
  return <section className={cx("flex flex-col gap-3 rounded-2xl border border-line-soft bg-canvas/70 p-4 sm:p-5", className)}>
    <h4 className="flex items-center gap-2 text-sm font-bold text-ink"><span className="flex size-7 items-center justify-center rounded-lg bg-brand-blue-soft text-brand-blue-deep"><Icon name={icon} size={15} /></span>{title}</h4>
    {children}
  </section>;
}

export function LivePaymentHistory() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [chosen, setChosen] = useState<Record<string, File | undefined>>({});
  const [validFiles, setValidFiles] = useState<Record<string, ProofValidity | undefined>>({});
  const [proofMessages, setProofMessages] = useState<Record<string, string | undefined>>({});
  const [uploadKeys, setUploadKeys] = useState<Record<string, string | undefined>>({});
  const [lateOpen, setLateOpen] = useState<Record<string, boolean | undefined>>({});
  const [notice, setNotice] = useState("");
  const selectedFiles = useRef<Record<string, File | undefined>>({});
  const pickedFor = useRef<Record<string, File | undefined>>({});

  const load = async () => {
    const response = await fetch("/api/payments");
    const body = await readJson<{ payments: Payment[]; registrations: Registration[] }>(response);
    if (!response.ok) throw new Error(body.error?.message ?? "Riwayat pembayaran gagal dimuat.");
    setPayments(body.payments ?? []);
    setRegistrations(body.registrations ?? []);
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
      const body = await readJson(response);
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

  const clearProof = (key: string) => {
    selectedFiles.current[key] = undefined;
    pickedFor.current[key] = undefined;
    setFiles((current) => ({ ...current, [key]: undefined }));
    setChosen((current) => ({ ...current, [key]: undefined }));
    setValidFiles((current) => ({ ...current, [key]: undefined }));
    setUploadKeys((current) => ({ ...current, [key]: undefined }));
  };

  const selectProof = (paymentId: string, picked: File | undefined) => {
    selectedFiles.current[paymentId] = undefined;
    setFiles((current) => ({ ...current, [paymentId]: undefined }));
    setChosen((current) => ({ ...current, [paymentId]: picked }));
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
      const uploadBody = await readJson(uploadResponse);
      if (!uploadResponse.ok) throw new ProofError(uploadBody.error?.message ?? "Bukti gagal diunggah.", uploadBody.error?.code, uploadResponse.status);

      const submitForm = new FormData(); submitForm.set("intent", "SUBMIT");
      const submitResponse = await fetch(`/api/payments/${payment.id}/proof`, { method: "POST", body: submitForm });
      const submitBody = await readJson(submitResponse);
      if (!submitResponse.ok) throw new ProofError(submitBody.error?.message ?? "Bukti gagal disubmit.", submitBody.error?.code, submitResponse.status);

      clearProof(payment.id);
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
      const body = await readJson<{ message?: string }>(response);
      if (!response.ok) throw new ProofError(body.error?.message ?? "Laporan gagal dikirim.", body.error?.code, response.status);
      clearProof(key);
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

  const proofPicker = (key: string, label: string) => <FilePicker
    label={label}
    hint={PROOF_HINT}
    compress
    file={files[key] ?? chosen[key]}
    status={validFiles[key]}
    message={proofMessages[key]}
    disabled={busy === key}
    onChange={(picked) => selectProof(key, picked)}
  />;

  return <div className="flex flex-col gap-5">
    {error && <p role="alert" className="flex items-start gap-2 rounded-2xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"><Icon name="warning" size={18} className="mt-px flex-none" />{error}</p>}
    {notice && <p role="status" className="flex items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink"><Icon name="check" size={18} className="mt-px flex-none text-success" />{notice}</p>}

    {registrations.length > 0 && <Card as="section" className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-brand-lime text-brand-navy"><Icon name="qr" size={20} /></span>
        <div><h2 className="text-[17px] font-bold">Tagihan VIP</h2><p className="text-sm text-ink-muted">Buat tagihan QRIS dari pendaftaran VIP yang menunggu pembayaran.</p></div>
      </div>
      <ul className="flex flex-col gap-2.5">
        {registrations.map((registration) => <li key={registration.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-soft bg-canvas/70 p-4">
          <div className="min-w-0"><p className="truncate font-semibold">{registration.competition.name}</p><p className="text-sm font-bold text-brand-blue-deep">{formatRupiah(Number(registration.amount))}</p></div>
          <Button variant="blue" disabled={!!busy} onClick={() => void create(registration.id)}><Icon name="qr" size={16} />{busy === registration.id ? "Membuat…" : "Buat tagihan QRIS"}</Button>
        </li>)}
      </ul>
    </Card>}

    <section aria-labelledby="riwayat-pembayaran" className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3 px-1">
        <div>
          <h2 id="riwayat-pembayaran" className="text-[17px] font-bold">Riwayat pembayaran</h2>
          {!loading && payments.length > 0 && <p className="text-sm text-ink-muted">{payments.length} transaksi</p>}
        </div>
      </div>

      {loading && <div className="flex flex-col gap-4" aria-busy="true" aria-label="Memuat transaksi">
        {[0, 1].map((index) => <div key={index} className="h-40 animate-pulse rounded-[28px] bg-surface motion-reduce:animate-none" />)}
        <p className="sr-only">Memuat transaksi…</p>
      </div>}
      {!loading && payments.length === 0 && <Card className="flex flex-col items-center gap-2 py-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-canvas text-ink-muted"><Icon name="card" size={22} /></span>
        <p className="font-semibold">Belum ada transaksi</p>
        <p className="text-sm text-ink-muted">Tagihan pendaftaran VIP dan tambah mapel akan muncul di sini.</p>
      </Card>}

      {[...payments].sort((a, b) => Number(displayStatus(a) === "EXPIRED") - Number(displayStatus(b) === "EXPIRED") || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((payment) => {
        const status = displayStatus(payment);
        // Tagihan kedaluwarsa yang sudah punya pengganti (tagihan lebih baru untuk pendaftaran yang sama)
        // cukup tampil ringkas sebagai riwayat, supaya peserta tidak melihat dua area unggah bukti.
        const replacement = status === "EXPIRED" ? payments.find((other) => other.id !== payment.id && other.registration.id === payment.registration.id && other.purpose === payment.purpose && new Date(other.createdAt) > new Date(payment.createdAt) && !["EXPIRED", "CANCELLED", "FAILED"].includes(displayStatus(other))) : undefined;
        const canSubmitProof = (payment.status === "PENDING" || payment.status === "PROCESSING" || payment.status === "REJECTED") && (payment.status === "REJECTED" || new Date(payment.expiresAt) > new Date());
        const showQr = !!payment.qrPayload && payment.status !== "PAID" && status !== "EXPIRED";
        const lateKey = `late:${payment.id}`;
        return <Card as="article" key={payment.id} className="flex flex-col gap-5 p-0! sm:p-0!">
          <header className="flex flex-col gap-4 border-b border-line-soft p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className={cx("flex size-11 flex-none items-center justify-center rounded-2xl", status === "PAID" ? "bg-success-soft text-success" : "bg-brand-blue-soft text-brand-blue-deep")}><Icon name={status === "PAID" ? "check" : "card"} size={20} /></span>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-xs font-bold tracking-wide text-ink-muted uppercase">{payment.purpose === "SUBJECT_ADDON" ? "Tambah mapel" : payment.purpose === "EVALUATION_ACCESS" ? "Evaluasi & pembahasan" : "Pendaftaran VIP"}</p>
                <h3 className="text-base leading-snug font-bold text-ink sm:text-[17px]">{payment.registration.competition.name}</h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-muted">
                  <span className="rounded-md border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">{payment.invoiceNumber}</span>
                  <span className="inline-flex items-center gap-1"><Icon name="calendar" size={13} />{formatDate(payment.createdAt)}</span>
                  <span className="inline-flex items-center gap-1"><Icon name="qr" size={13} />QRIS</span>
                </div>
              </div>
            </div>
            <div className="flex flex-row items-center justify-between gap-2 sm:flex-col sm:items-end">
              <p className="text-xl font-bold tracking-tight text-ink tabular-nums sm:text-2xl">{formatRupiah(Number(payment.amount))}</p>
              <Badge tone={statusTone(status)}><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{labels[status] ?? payment.status}</Badge>
            </div>
          </header>

          <div className="flex flex-col gap-4 px-5 pb-5 sm:px-6 sm:pb-6">
            {payment.failureReason && !payment.failureReason.startsWith("ANOMALI") && <p role="alert" className="flex items-start gap-2 rounded-2xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"><Icon name="warning" size={18} className="mt-px flex-none" />{payment.failureReason}</p>}
            {payment.status === "REJECTED" && <p className="flex items-start gap-2 text-sm font-semibold text-danger"><Icon name="info" size={18} className="mt-px flex-none" />Bukti ditolak. Unggah ulang bukti yang jelas dan sesuai transaksi.</p>}

            {showQr && payment.qrPayload && <Section title="Instruksi pembayaran QRIS" icon="qr">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                {payment.qrPayload.startsWith("/api/payments/qris")
                  // QRIS panitia: bila dihapus admin, tampil pesan "QRIS belum tersedia" (bukan gambar rusak).
                  ? <StaticQrisImage src={payment.qrPayload} alt="Kode QR pembayaran" imgClassName="size-44 object-contain" caption={false} className="flex-none self-center sm:max-w-60 sm:self-start" />
                  : isQrImage(payment.qrPayload)
                  // eslint-disable-next-line @next/next/no-img-element -- QR dinamis dari API/data URL.
                  ? <img src={payment.qrPayload} alt="Kode QR pembayaran" className="size-52 flex-none self-center rounded-2xl border border-line bg-white object-contain p-3 shadow-sm sm:self-start" />
                  : <p className="break-all rounded-xl border border-line bg-surface p-3 font-mono text-xs sm:max-w-60">{payment.qrPayload}</p>}
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <ol className="flex flex-col gap-2.5 text-sm text-ink">
                    {[
                      <>Buka aplikasi m-banking atau e-wallet yang mendukung QRIS, lalu pindai kode QR.</>,
                      <>Bayar <strong className="font-bold">tepat {formatRupiah(Number(payment.amount))}</strong> sesuai nominal tagihan.</>,
                      <>Simpan tangkapan layar atau foto bukti transfer yang berhasil.</>,
                      <>Unggah bukti di bawah, lalu tekan <strong className="font-bold">Submit Bukti Pembayaran</strong>.</>,
                    ].map((step, index) => <li key={index} className="flex gap-2.5"><span className="flex size-6 flex-none items-center justify-center rounded-full bg-brand-blue text-xs font-bold text-white">{index + 1}</span><span className="pt-0.5">{step}</span></li>)}
                  </ol>
                  {(payment.status === "PENDING" || payment.status === "PROCESSING") && <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-warning-soft px-3 py-1.5 text-xs font-semibold text-warning-ink"><Icon name="clock" size={14} />Bayar sebelum {formatDate(payment.expiresAt)}</p>}
                  <p className="text-xs text-ink-muted">QRIS dan unggahan bukti tidak otomatis melunasi transaksi. Pembayaran lunas setelah admin menyetujui bukti.</p>
                </div>
              </div>
            </Section>}

            {canSubmitProof && <Section title={payment.status === "REJECTED" ? "Unggah ulang bukti pembayaran" : "Unggah bukti pembayaran"} icon="image">
              {proofPicker(payment.id, "Bukti pembayaran")}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="blue" className="w-full sm:w-auto" disabled={!!busy || validFiles[payment.id] !== "valid"} onClick={() => void submitProof(payment)}><Icon name="send" size={16} />{busy === payment.id ? "Mengirim…" : "Submit Bukti Pembayaran"}</Button>
              </div>
            </Section>}

            {replacement && <div className="flex flex-col gap-3 rounded-2xl bg-canvas px-4 py-3 text-sm text-ink-muted">
              <p className="flex items-start gap-2"><Icon name="info" size={18} className="mt-px flex-none" /><span>Tagihan ini sudah kedaluwarsa dan diganti tagihan baru <span className="font-mono text-ink">{replacement.invoiceNumber}</span> di atas. Bayar dan unggah bukti lewat tagihan baru tersebut.</span></p>
              {payment.purpose === "REGISTRATION" && payment.expiryCase?.status !== "AWAITING_REVIEW" && !lateOpen[payment.id] && <button type="button" className="self-start text-xs font-semibold text-brand-blue-deep underline underline-offset-2" onClick={() => setLateOpen((current) => ({ ...current, [payment.id]: true }))}>Terlanjur membayar tagihan lama ini? Laporkan di sini</button>}
              {payment.expiryCase?.status === "AWAITING_REVIEW" && <p className="font-semibold text-ink">Laporan pembayaran tagihan ini sedang menunggu keputusan admin.</p>}
              {lateOpen[payment.id] && payment.expiryCase?.status !== "AWAITING_REVIEW" && <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-ink">
                <p className="text-xs text-ink-muted">Unggah bukti transfer untuk tagihan <span className="font-mono">{payment.invoiceNumber}</span> dengan nominal {formatRupiah(Number(payment.amount))}. Admin akan memeriksanya sebelum pendaftaran diaktifkan.</p>
                {proofPicker(lateKey, "Bukti pembayaran tagihan lama")}
                <div className="flex justify-end gap-2"><Button variant="outline" disabled={!!busy} onClick={() => setLateOpen((current) => ({ ...current, [payment.id]: false }))}>Batal</Button><Button variant="blue" disabled={!!busy || validFiles[lateKey] !== "valid"} onClick={() => void submitLate(payment)}><Icon name="send" size={16} />{busy === lateKey ? "Mengirim…" : "Kirim Laporan Pembayaran"}</Button></div>
              </div>}
            </div>}

            {status === "EXPIRED" && !replacement && <Note tone="warning" className="flex flex-col gap-3">
              <p className="flex items-start gap-2"><Icon name="clock" size={18} className="mt-0.5 flex-none" /><span>Batas waktu tagihan ini sudah habis, sehingga bukti tidak dapat dikirim untuk tagihan ini. Tagihan lama tetap tersimpan di riwayat. Untuk membayar, buat tagihan QRIS baru dengan nominal terbaru.</span></p>
              {payment.expiryCase?.status === "AWAITING_REVIEW" && <p className="font-semibold">Laporan sudah bayar untuk tagihan ini{payment.expiryCase.proofUploadedAt ? ` (dikirim ${formatDate(payment.expiryCase.proofUploadedAt)})` : ""} sedang menunggu keputusan admin. Pendaftaranmu belum aktif sampai admin menyetujui.</p>}
              {payment.expiryCase?.status === "REJECTED" && <p className="font-semibold text-danger">Laporan sudah bayar ditolak{payment.expiryCase.reviewNote ? `: ${payment.expiryCase.reviewNote}` : "."} Kamu dapat mengunggah ulang bukti yang benar.</p>}
              <div className="flex flex-wrap gap-2">
                {payment.purpose === "EVALUATION_ACCESS"
                  ? <a href="/hasil" className="text-sm font-semibold text-brand-blue-deep underline">Buat tagihan baru dari halaman Hasil</a>
                  : <Button variant="blue" disabled={!!busy} onClick={() => void create(payment.registration.id)}><Icon name="qr" size={16} />{busy === payment.registration.id ? "Membuat tagihan…" : "Buat Tagihan QRIS Baru"}</Button>}
                {payment.purpose === "REGISTRATION" && payment.expiryCase?.status !== "AWAITING_REVIEW" && <Button variant="outline" aria-expanded={!!lateOpen[payment.id]} disabled={!!busy} onClick={() => setLateOpen((current) => ({ ...current, [payment.id]: !current[payment.id] }))}>Saya Sudah Membayar Tagihan Ini</Button>}
              </div>
              {lateOpen[payment.id] && payment.expiryCase?.status !== "AWAITING_REVIEW" && <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-ink">
                <p className="text-xs text-ink-muted">Unggah bukti transfer untuk tagihan <span className="font-mono">{payment.invoiceNumber}</span> dengan nominal {formatRupiah(Number(payment.amount))}. Admin akan memeriksanya sebelum pendaftaran diaktifkan.</p>
                {proofPicker(lateKey, "Bukti pembayaran tagihan lama")}
                <div className="flex justify-end"><Button variant="blue" className="w-full sm:w-auto" disabled={!!busy || validFiles[lateKey] !== "valid"} onClick={() => void submitLate(payment)}><Icon name="send" size={16} />{busy === lateKey ? "Mengirim…" : "Kirim Laporan Pembayaran"}</Button></div>
              </div>}
            </Note>}

            {payment.hasUploadedProof && payment.status !== "PENDING_VERIFICATION" && payment.status !== "PAID" && <Note tone="warning">Bukti sudah diunggah, tetapi status belum berubah. Submit bukti untuk mengirimkannya ke verifikasi panitia.</Note>}
            {payment.status === "PENDING_VERIFICATION" && <Note tone="warning" className="flex items-start gap-2"><Icon name="clock" size={18} className="mt-0.5 flex-none" /><span>Bukti terkirim dan menunggu verifikasi panitia. Ini belum berarti pembayaran lunas.</span></Note>}
            {payment.status === "PAID" && <p className="flex items-center gap-2 rounded-2xl bg-success-soft px-4 py-3 text-sm font-semibold text-success"><Icon name="check" size={18} />Pembayaran lunas{payment.paidAt ? ` · ${formatDate(payment.paidAt)}` : ""}</p>}

            {(payment.proofUrl || payment.status === "PENDING" || payment.status === "PROCESSING") && <div className="flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
              {(payment.status === "PENDING" || payment.status === "PROCESSING") && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void recheck(payment.id)}><Icon name="refresh" size={14} />{busy === payment.id ? "Memuat…" : "Perbarui status"}</Button>}
              {payment.proofUrl && <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-brand-blue-deep transition hover:bg-brand-blue-tint"><Icon name="eye" size={14} />Lihat bukti yang dikirim</a>}
            </div>}
          </div>
        </Card>;
      })}
    </section>
  </div>;
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Button, cx } from "@/components/ui/primitives";
import { FilePicker } from "@/components/ui/file-picker";
import { vipAddonPrice, type VipPricing } from "@/lib/pricing";
import { readJson } from "@/lib/read-json";
import { formatRupiah } from "@/lib/sample/event";
import { StaticQrisImage } from "@/components/payments/static-qris";

type AddonPayment = { id: string; qrPayload: string | null; amount: string; status: string; hasUploadedProof?: boolean };
type AddSubjectsProps = {
  registrationId: string;
  availableSubjects: Array<{ id: string; name: string }>;
  ownedSubjects: Array<{ id: string; name: string }>;
  maxSubjects: number;
  registrationType: "FREE" | "VIP";
  pricing: VipPricing;
  onClose: () => void;
  onChanged: () => void;
};

/** Mapel yang termasuk gratis pada jalur Gratis (sama dengan server: pricingOf(c, "FREE")). */
const FREE_INCLUDED_SUBJECTS = 5;
const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PROOF_MAX_BYTES = 4 * 1024 * 1024;
const STATIC_QRIS_URL = "/api/payments/qris";

/** QRIS panitia (gambar dinamis dari server, atau payload teks). */
function QrisBlock({ src, label }: { src: string | null; label: string }) {
  if (!src) return null;
  // QRIS panitia: bila dihapus admin, tampil pesan "QRIS belum tersedia" (bukan gambar rusak).
  if (src.startsWith(STATIC_QRIS_URL)) return <StaticQrisImage src={src} alt={label} imgClassName="size-56 object-contain" caption={false} className="w-full max-w-64" />;
  return (
    <div className="flex flex-none flex-col items-center gap-2 rounded-[20px] bg-white p-3 ring-1 ring-line">
      {src.startsWith("https://") ? (
        <a href={src} target="_blank" rel="noopener noreferrer" aria-label="Buka QRIS ukuran penuh">
          {/* eslint-disable-next-line @next/next/no-img-element -- provider returns a dynamic QR image URL */}
          <img src={src} alt={label} className="size-56 object-contain" />
        </a>
      ) : <code className="max-w-56 break-all text-xs text-brand-navy">{src}</code>}
      <span className="text-xs font-bold tracking-[1px] text-brand-navy/70">QRIS</span>
    </div>
  );
}

export function AddSubjects({ registrationId, availableSubjects, ownedSubjects, maxSubjects, registrationType, pricing, onClose, onChanged }: AddSubjectsProps) {
  const [picked, setPicked] = useState<string[]>([]);
  const [stage, setStage] = useState<"pick" | "pay" | "done">("pick");
  const [justAdded, setJustAdded] = useState<string[]>([]);
  const [payment, setPayment] = useState<AddonPayment | null>(null);
  const [proof, setProof] = useState<File | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const ownedIds = new Set(ownedSubjects.map((subject) => subject.id));
  const namesById = useMemo(() => new Map(availableSubjects.map((subject) => [subject.id, subject.name])), [availableSubjects]);
  const available = availableSubjects.filter((subject) => !ownedIds.has(subject.id));
  const room = Math.max(0, maxSubjects - ownedSubjects.length);
  // Harus sama dengan server (payments/service.ts → pricingOf): Gratis = 5 mapel gratis, VIP = kuota harga dasar.
  const addonPricing: VipPricing = registrationType === "VIP" ? pricing : { vipPrice: 0, vipIncludedSubjects: FREE_INCLUDED_SUBJECTS, vipExtraSubjectPrice: pricing.vipExtraSubjectPrice };
  const included = addonPricing.vipIncludedSubjects;
  const fee = vipAddonPrice(ownedSubjects.length, picked.length, addonPricing);
  const paidCount = fee > 0 ? Math.round(fee / Math.max(1, addonPricing.vipExtraSubjectPrice)) : 0;
  const paymentId = payment?.id;
  const latest = useRef({ picked, namesById, onChanged });
  useEffect(() => { latest.current = { picked, namesById, onChanged }; }, [picked, namesById, onChanged]);

  const done = (ids: string[]) => {
    setJustAdded(ids.map((id) => namesById.get(id) ?? id));
    setPicked([]);
    setStage("done");
    onChanged();
  };

  useEffect(() => {
    if (!paymentId || stage === "done") return;
    const poll = async () => {
      try {
        const response = await fetch("/api/payments", { cache: "no-store" });
        const body = await readJson<{ payments?: Array<{ id: string; status?: string; hasUploadedProof?: boolean }> }>(response);
        if (!response.ok) return;
        const current = body.payments?.find((item) => item.id === paymentId);
        if (!current?.status) return;
        const status = current.status;
        setPayment((value) => value ? { ...value, status, hasUploadedProof: current.hasUploadedProof } : value);
        if (status === "PAID") {
          setJustAdded(latest.current.picked.map((id) => latest.current.namesById.get(id) ?? id));
          setPicked([]);
          setStage("done");
          latest.current.onChanged();
        }
      } catch { /* poll selanjutnya akan mencoba kembali */ }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 5000);
    return () => window.clearInterval(timer);
  }, [paymentId, stage]);

  const pickProof = (file: File | undefined) => {
    setNotice("");
    if (file && (!PROOF_TYPES.includes(file.type) || file.size < 1 || file.size > PROOF_MAX_BYTES)) {
      setProof(undefined);
      setError("Pilih gambar JPG, PNG, atau WebP dengan ukuran maksimal 4 MB.");
      return;
    }
    setError("");
    setProof(file);
  };

  /** Unggah bukti lalu kirim untuk diverifikasi dalam satu klik. */
  const sendProof = async (target: AddonPayment) => {
    if (!proof) return;
    const upload = new FormData();
    upload.set("intent", "UPLOAD");
    upload.set("idempotencyKey", crypto.randomUUID());
    upload.set("file", proof);
    const uploaded = await fetch(`/api/payments/${target.id}/proof`, { method: "POST", body: upload });
    const uploadBody = await readJson(uploaded);
    if (!uploaded.ok) throw new Error(uploadBody.error?.message ?? "Bukti pembayaran gagal diunggah.");
    const submit = new FormData();
    submit.set("intent", "SUBMIT");
    const submitted = await fetch(`/api/payments/${target.id}/proof`, { method: "POST", body: submit });
    const submitBody = await readJson<{ status?: string }>(submitted);
    if (!submitted.ok) throw new Error(submitBody.error?.message ?? "Submit bukti pembayaran gagal.");
    setPayment({ ...target, status: submitBody.status ?? "PENDING_VERIFICATION", hasUploadedProof: true });
    setProof(undefined);
    setNotice("Bukti pembayaran terkirim dan menunggu verifikasi panitia. Mapel masuk otomatis setelah disetujui.");
  };

  const submitSelection = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/registrations/${registrationId}/subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionSubjectIds: picked, idempotencyKey: crypto.randomUUID() }),
      });
      const body = await readJson<{ added?: boolean; payment?: AddonPayment | null }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Permintaan tambah mapel gagal.");
      if (body.added) done(picked);
      else if (body.payment) {
        const created = body.payment;
        setPayment(created);
        setStage("pay");
        // Bukti sudah dipilih di bawah QRIS → langsung dikirim bersama tagihan.
        if (proof && created.status !== "PAID" && created.status !== "PENDING_VERIFICATION") await sendProof(created);
      } else throw new Error("Tagihan tambah mapel tidak tersedia.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Permintaan tambah mapel gagal.");
    } finally {
      setBusy(false);
    }
  };

  const submitProof = async () => {
    if (!payment || !proof || busy) return;
    setBusy(true);
    setError("");
    try {
      await sendProof(payment);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Bukti pembayaran gagal dikirim.");
    } finally {
      setBusy(false);
    }
  };

  const proofPicker = (
    <FilePicker
      label="Bukti pembayaran"
      hint="JPG, PNG, atau WebP · maks. 4 MB (gambar besar diperkecil otomatis)"
      file={proof}
      onChange={pickProof}
      compress
      disabled={busy}
      buttonLabel="Pilih file bukti bayar"
      status={proof ? "valid" : undefined}
    />
  );

  if (stage === "done") {
    return (
      <div role="status" className="flex flex-col gap-3 rounded-2xl bg-success-soft p-4 text-sm text-success">
        <span className="flex items-start gap-2.5"><Icon name="check" size={18} strokeWidth={2.5} className="mt-0.5 flex-none" /><span><b>Mapel berhasil ditambahkan.</b> {justAdded.join(", ")} sudah masuk ke pendaftaranmu.</span></span>
        <span className="flex flex-wrap gap-2.5"><Link href="/kompetisi" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-success px-4 text-[13px] font-bold text-white">Lihat di Kompetisi Saya <Icon name="arrowRight" size={16} /></Link><button type="button" onClick={onClose} className="min-h-11 px-2 text-[13px] font-semibold underline underline-offset-2">Tutup</button></span>
      </div>
    );
  }

  if (stage === "pay" && payment) {
    const canUpload = payment.status !== "PAID" && payment.status !== "PENDING_VERIFICATION";
    return (
      <div className="flex flex-col items-center gap-5 rounded-2xl border border-line p-4 sm:flex-row sm:items-start">
        <QrisBlock src={payment.qrPayload} label="QRIS tambah mata pelajaran" />
        <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
          <span className="text-[13px] text-ink-muted">Tagihan tambah mapel · {payment.status === "PENDING_VERIFICATION" ? "menunggu verifikasi panitia" : payment.status === "REJECTED" ? "bukti ditolak, unggah ulang" : "menunggu pembayaran"}</span>
          <span className="tabular text-[28px] leading-tight font-semibold">{formatRupiah(Number(payment.amount))}</span>
          <span className="text-[13px]">{picked.map((id) => namesById.get(id) ?? id).join(", ")}</span>
          <p className="text-xs text-ink-muted">Mapel baru masuk ke Kompetisi Saya setelah pembayaran dikonfirmasi. Pantau status di <Link href="/pembayaran" className="font-bold text-brand-blue-deep underline">Pembayaran</Link>.</p>
          {notice && <p role="status" className="rounded-xl border border-success/40 bg-surface p-3 text-sm font-semibold text-success">{notice}</p>}
          {canUpload && (
            <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
              {proofPicker}
              <Button variant="blue" disabled={!proof || busy} className="min-h-11 self-start px-5" onClick={() => void submitProof()}>{busy ? "Mengirim bukti…" : "Kirim Bukti Pembayaran"}</Button>
            </div>
          )}
          {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap gap-2.5"><Button variant="outline" className="min-h-12 px-5" onClick={onClose}>Tutup</Button></div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line p-4">
      {room <= 0 || available.length === 0 ? <p className="text-[13px] text-ink-muted">{room <= 0 ? `Kamu sudah mencapai batas maksimal ${maxSubjects} mapel.` : "Semua mapel yang dibuka panitia untuk jenjangmu di event ini sudah kamu ambil. Mapel lain akan muncul di sini bila panitia menambahkannya."}</p> : <fieldset className="flex flex-col"><legend className="mb-2.5 text-[13px] font-semibold">Pilih mapel yang mau ditambah · {registrationType === "FREE" ? `${included} mapel pertama gratis, mapel ke-${included + 1} dst.` : `setelah ${included} mapel,`} +{formatRupiah(addonPricing.vipExtraSubjectPrice)}/mapel</legend><div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 lg:grid-cols-3">{available.map(({ id, name }) => { const on = picked.includes(id); const disabled = !on && picked.length >= room; return <label key={id} className={cx("flex min-h-12 items-center gap-3 rounded-[14px] border-2 px-3.5 text-sm font-semibold transition", on ? "border-brand-blue bg-brand-blue-tint" : "border-line bg-surface", disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer hover:border-brand-blue/50")}><input type="checkbox" checked={on} disabled={disabled} onChange={() => setPicked((current) => on ? current.filter((value) => value !== id) : current.length >= room ? current : [...current, id])} className="size-[18px] flex-none accent-brand-blue" />{name}</label>; })}</div></fieldset>}
      {fee > 0 && (
        <section aria-labelledby="addon-fee-title" className="flex flex-col items-center gap-4 rounded-2xl border border-brand-blue/30 bg-brand-blue-tint p-4 sm:flex-row sm:items-start">
          <QrisBlock src={STATIC_QRIS_URL} label="QRIS panitia untuk biaya tambah mapel" />
          <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h3 id="addon-fee-title" className="text-sm font-bold">Bayar mapel tambahan dengan QRIS</h3>
              <span className="tabular text-2xl font-semibold">{formatRupiah(fee)}</span>
              <span className="text-xs text-ink-muted">{paidCount} mapel di atas {included} mapel {registrationType === "FREE" ? "gratis" : "termasuk paket"} × {formatRupiah(addonPricing.vipExtraSubjectPrice)}</span>
            </div>
            <ol className="list-decimal pl-[18px] text-[13px] leading-[1.7] text-ink-muted">
              <li>Pindai QRIS dan bayar tepat {formatRupiah(fee)}.</li>
              <li>Pilih tangkapan layar bukti pembayaran (opsional sekarang, bisa diunggah setelah tagihan dibuat).</li>
              <li>Tekan tombol di bawah; mapel masuk setelah panitia memverifikasi pembayaran.</li>
            </ol>
            {proofPicker}
          </div>
        </section>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {room <= 0 || available.length === 0 ? <div className="flex justify-end"><Button variant="outline" className="min-h-11 px-5" onClick={onClose}>Tutup</Button></div> : <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-3.5"><span className="flex flex-col"><span className="text-xs font-semibold text-ink-muted">Biaya tambahan</span><span className="tabular text-2xl font-semibold">{formatRupiah(fee)}</span><span className="text-xs text-ink-muted">{picked.length} mapel dipilih · nominal final dihitung server</span></span><span className="flex flex-wrap gap-2.5"><Button variant="outline" className="min-h-12 px-5" onClick={onClose}>Batal</Button><Button variant="blue" className="min-h-12 px-6 text-[15px]" disabled={picked.length === 0 || busy} onClick={() => void submitSelection()}>{busy ? "Memproses…" : fee === 0 ? "Tambahkan mapel" : proof ? `Kirim tagihan ${formatRupiah(fee)} & bukti bayar` : `Buat tagihan ${formatRupiah(fee)}`}</Button></span></div>}
    </div>
  );
}

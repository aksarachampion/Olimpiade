"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminButton, Segmented, StatusPill, TextArea, fmtDate, rupiah } from "@/components/admin/kit";

type CaseStatus = "AWAITING_REVIEW" | "REJECTED" | "APPROVED";

type CaseRow = {
  id: string;
  status: CaseStatus;
  proofUploadedAt: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  hasProof: boolean;
  createdAt: string;
  payment: {
    id: string;
    invoiceNumber: string;
    amount: string;
    status: string;
    createdAt: string;
    expiresAt: string;
    registration: {
      id: string;
      registrationType: string;
      status: string;
      fullName: string;
      school: string;
      account: { name: string; email: string };
      competition: string;
      payments: Array<{ id: string; invoiceNumber: string; amount: string; status: string; createdAt: string; expiresAt: string; paidAt: string | null; hasProof: boolean }>;
    };
  };
  history?: Array<{ previous: string | null; status: string; method: string | null; note: string | null; createdAt: string; actor: { name: string; role: string } | null }>;
};

const statusOptions: { value: CaseStatus; label: string }[] = [
  { value: "AWAITING_REVIEW", label: "Menunggu" },
  { value: "REJECTED", label: "Ditolak" },
  { value: "APPROVED", label: "Disetujui" },
];

const paymentLabel: Record<string, string> = {
  PENDING: "Menunggu bayar",
  PROCESSING: "Diproses",
  PENDING_VERIFICATION: "Menunggu verifikasi",
  REJECTED: "Ditolak",
  PAID: "Lunas",
  FAILED: "Gagal",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
};

function errorText(json: unknown, fallback: string) {
  const error = (json as { error?: { message?: string } } | null)?.error;
  return error?.message ?? fallback;
}

export function ExpiredCaseManager() {
  const [status, setStatus] = useState<CaseStatus>("AWAITING_REVIEW");
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<CaseRow | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/expired-payment-cases?status=${status}`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorText(json, "Antrean kasus gagal dimuat."));
      setCases(json.cases as CaseRow[]);
    } catch (error) {
      setMessage({ tone: "err", text: error instanceof Error ? error.message : "Antrean kasus gagal dimuat." });
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async API results synchronize this mounted queue.
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    fetch(`/api/admin/expired-payment-cases/${selectedId}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(errorText(json, "Detail kasus gagal dimuat."));
        if (active) setLoaded(json.case as CaseRow);
      })
      .catch((error) => active && setMessage({ tone: "err", text: error instanceof Error ? error.message : "Detail kasus gagal dimuat." }));
    return () => {
      active = false;
    };
  }, [selectedId]);

  // Detail hanya dipakai bila sesuai kasus yang sedang dipilih (hindari menampilkan detail lama).
  const detail = loaded && loaded.id === selectedId ? loaded : null;
  const isOpen = detail?.status === "AWAITING_REVIEW";

  async function decide(decision: "APPROVE" | "REJECT") {
    if (!detail) return;
    if (note.trim().length < 5) {
      setMessage({ tone: "err", text: decision === "APPROVE" ? "Isi catatan persetujuan minimal 5 karakter." : "Isi alasan penolakan minimal 5 karakter." });
      return;
    }
    if (decision === "APPROVE" && !window.confirm("Setujui kasus ini? Pembayaran akan ditandai lunas dan pendaftaran diaktifkan.")) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/expired-payment-cases/${detail.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: note.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorText(json, "Keputusan gagal disimpan."));
      setNote("");
      setMessage({
        tone: "ok",
        text: decision === "APPROVE" ? "Kasus disetujui. Pembayaran lunas dan pendaftaran aktif." : "Kasus ditolak. Peserta dapat mengunggah ulang bukti.",
      });
      setSelectedId(null);
      await loadList();
    } catch (error) {
      setMessage({ tone: "err", text: error instanceof Error ? error.message : "Keputusan gagal disimpan." });
    } finally {
      setBusy(false);
    }
  }



  return (
    <section className="rounded-3xl border border-line-soft bg-surface p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Antrean Pelaporan Tagihan Kedaluwarsa</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Peserta melaporkan sudah membayar tagihan yang sudah kedaluwarsa. Kasus ini tidak otomatis lunas; keputusan ada di admin.
          </p>
        </div>
        <Segmented id="expired-case-status" label="Status kasus" value={status} onChange={(v) => { setStatus(v); setSelectedId(null); }} options={statusOptions} />
      </div>

      {message && (
        <div role="status" className={`mt-4 rounded-2xl px-4 py-3 text-sm ${message.tone === "ok" ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
          {message.text}
        </div>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="overflow-x-auto">
          {loading ? (
            <p className="py-8 text-sm text-ink-muted">Memuat antrean…</p>
          ) : cases.length === 0 ? (
            <p className="py-8 text-sm text-ink-muted">Tidak ada kasus pada status ini.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-ink-muted">
                <tr>
                  <th className="py-2 pr-3">Peserta</th>
                  <th className="py-2 pr-3">Tagihan</th>
                  <th className="py-2 pr-3">Nominal</th>
                  <th className="py-2 pr-3">Bukti dikirim</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => { setSelectedId(item.id); setMessage(null); }}
                    className={`cursor-pointer border-t border-line-soft hover:bg-canvas ${selectedId === item.id ? "bg-brand-navy/5" : ""}`}
                  >
                    <td className="py-2 pr-3">
                      <div className="font-medium">{item.payment.registration.fullName}</div>
                      <div className="text-xs text-ink-muted">{item.payment.registration.account.email}</div>
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{item.payment.invoiceNumber}</td>
                    <td className="py-2 pr-3">{rupiah(Number(item.payment.amount))}</td>
                    <td className="py-2 pr-3 text-xs">{item.proofUploadedAt ? fmtDate(item.proofUploadedAt, true) : "—"}</td>
                    <td className="py-2"><StatusPill status={item.status === "AWAITING_REVIEW" ? "PENDING_VERIFICATION" : item.status === "APPROVED" ? "PAID" : "REJECTED"} label={statusLabel(item.status)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div>
          {!detail ? (
            <p className="py-8 text-sm text-ink-muted">Pilih kasus untuk melihat bukti dan riwayat.</p>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl bg-canvas p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">{detail.payment.registration.fullName}</div>
                  <StatusPill status={detail.status === "AWAITING_REVIEW" ? "PENDING_VERIFICATION" : detail.status === "APPROVED" ? "PAID" : "REJECTED"} label={statusLabel(detail.status)} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <dt className="text-ink-muted">Akun</dt><dd>{detail.payment.registration.account.name} · {detail.payment.registration.account.email}</dd>
                  <dt className="text-ink-muted">Sekolah</dt><dd>{detail.payment.registration.school}</dd>
                  <dt className="text-ink-muted">Kompetisi</dt><dd>{detail.payment.registration.competition}</dd>
                  <dt className="text-ink-muted">Tagihan</dt><dd className="font-mono">{detail.payment.invoiceNumber}</dd>
                  <dt className="text-ink-muted">Nominal</dt><dd>{rupiah(Number(detail.payment.amount))}</dd>
                  <dt className="text-ink-muted">Dibuat</dt><dd>{fmtDate(detail.payment.createdAt, true)}</dd>
                  <dt className="text-ink-muted">Kedaluwarsa</dt><dd>{fmtDate(detail.payment.expiresAt, true)}</dd>
                  <dt className="text-ink-muted">Bukti dikirim</dt><dd>{detail.proofUploadedAt ? fmtDate(detail.proofUploadedAt, true) : "—"}</dd>
                </dl>
              </div>

              {detail.hasProof ? (
                // eslint-disable-next-line @next/next/no-img-element -- bukti dilayani dari rute privat
                <img src={`/api/payments/${detail.payment.id}/late-proof`} alt="Bukti pembayaran tagihan kedaluwarsa" className="max-h-96 w-full rounded-2xl border border-line bg-surface object-contain" />
              ) : (
                <p className="rounded-2xl bg-warning-soft p-4 text-sm text-warning">Bukti tidak ditemukan. Jangan setujui kasus ini.</p>
              )}

              <div>
                <h3 className="text-sm font-semibold">Semua tagihan pendaftaran ini</h3>
                <ul className="mt-2 flex flex-col gap-2 text-xs">
                  {detail.payment.registration.payments.map((p) => (
                    <li key={p.id} className={`rounded-xl border p-3 ${p.id === detail.payment.id ? "border-brand-navy/40" : "border-line"}`}>
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-mono">{p.invoiceNumber}</span>
                        <span>{paymentLabel[p.status] ?? p.status} · {rupiah(Number(p.amount))}</span>
                      </div>
                      <div className="mt-1 text-ink-muted">
                        Dibuat {fmtDate(p.createdAt, true)} · Kedaluwarsa {fmtDate(p.expiresAt, true)}
                        {p.paidAt ? ` · Dibayar ${fmtDate(p.paidAt, true)}` : ""}
                        {p.hasProof ? " · Ada bukti" : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {detail.history && detail.history.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold">Riwayat</h3>
                  <ul className="mt-2 flex flex-col gap-1 text-xs text-ink-muted">
                    {detail.history.map((h, i) => (
                      <li key={i}>
                        <span className="text-ink-muted">{fmtDate(h.createdAt, true)}</span> · {h.previous ? `${paymentLabel[h.previous] ?? h.previous} → ` : ""}{paymentLabel[h.status] ?? h.status}
                        {h.actor ? ` · ${h.actor.name}` : ""}
                        {h.note ? ` · ${historyNote(h.note)}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {detail.reviewNote && !isOpen && (
                <p className="rounded-2xl bg-canvas p-3 text-sm">Catatan keputusan: {detail.reviewNote}</p>
              )}

              {isOpen && (
                <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
                  <label className="text-sm font-medium" htmlFor="expired-case-note">Catatan keputusan (wajib)</label>
                  <TextArea id="expired-case-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: bukti transfer cocok dengan nominal dan tanggal" />
                  <div className="flex flex-wrap gap-2">
                    <AdminButton variant="primary" disabled={busy} onClick={() => decide("APPROVE")}>Setujui &amp; lunasi</AdminButton>
                    <AdminButton variant="danger" disabled={busy} onClick={() => decide("REJECT")}>Tolak dengan alasan</AdminButton>
                  </div>
                  <p className="text-xs text-ink-muted">Persetujuan memakai alur pelunasan yang sama dengan pembayaran biasa, termasuk pengaman pembayaran ganda.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function statusLabel(status: CaseStatus) {
  return status === "AWAITING_REVIEW" ? "Menunggu keputusan" : status === "APPROVED" ? "Disetujui" : "Ditolak";
}

/** Catatan riwayat berformat JSON (bukti) ditampilkan ringkas; teks biasa ditampilkan apa adanya. */
function historyNote(note: string) {
  try {
    const parsed = JSON.parse(note) as { action?: string };
    if (parsed?.action === "LATE_PROOF_UPLOADED") return "Bukti dikirim peserta";
  } catch {
    /* teks biasa */
  }
  return note;
}

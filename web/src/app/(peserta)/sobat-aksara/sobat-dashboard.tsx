"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { formatRupiah } from "@/lib/sample/event";
import { calculateAffiliateEarnings, type AffiliateTier } from "@/lib/affiliate-pricing";
import { readJson } from "@/lib/read-json";

type Program = {
  id: string;
  isActive: boolean;
  competition: { id: string; name: string; status: string; eventEndAt: string | Date | null; registrationCloseAt: string | Date | null };
  name: string;
  whatsappGroupUrl: string | null;
  referralDiscount: string;
  minimumPayoutReferrals: number;
  feeTiers: AffiliateTier[];
  bonusTiers: AffiliateTier[];
  eligibleVip: boolean;
  application: { status: string; submittedAt: string | Date; reviewNote: string | null; codeMode: "AUTO" | "CUSTOM"; requestedCode: string | null; codeReviewStatus: string; codeReviewNote: string | null } | null;
  affiliate: null | {
    id: string; status: string; joinedAt: string | Date; code: string | null; codeConfirmed: boolean; codeActive: boolean | null;
    referrals: Array<{ id: string; name: string; status: string; paymentStatus: string; createdAt: string | Date; discountAmount: string }>;
    validCount: number; pendingCount: number; feeAmount: string; bonusPerReferral: string; bonusAmount: string; totalEarnings: string;
    frozenBalance: string; availableBalance: string; paidAmount: string; canPayout: boolean;
    earningHistory: Array<{ id: string; validReferralCount: number; feeAmount: string; bonusPerReferral: string; bonusAmount: string; totalAmount: string; createdAt: string | Date }>;
    payouts: Array<{ id: string; status: string; amount: string; requestedAt: string | Date; paidAt: string | Date | null; paymentNote: string | null; history: Array<{ fromStatus: string | null; toStatus: string; note: string | null; createdAt: string | Date }> }>;
  };
};

const statusText: Record<string, string> = { WAITING_PAYMENT: "Menunggu pembayaran", WAITING_VERIFICATION: "Menunggu verifikasi", VALID: "Terverifikasi", CANCELLED: "Dibatalkan", REVERSED: "Dikembalikan" };

export function SobatAksaraDashboard({ programs }: { programs: Program[] }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [codeModes, setCodeModes] = useState<Record<string, "AUTO" | "CUSTOM">>({});
  const [codeDrafts, setCodeDrafts] = useState<Record<string, string>>({});
  const [copiedAffiliateId, setCopiedAffiliateId] = useState<string | null>(null);

  async function post(body: Record<string, string>) {
    setBusy(body.action ?? "action"); setError(""); setMessage("");
    try {
      const response = await fetch("/api/affiliate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await readJson<{ error?: unknown }>(response);
      if (!response.ok) {
        const err = result.error as { message?: string } | string | undefined;
        throw new Error(typeof err === "string" ? err : err?.message ?? "Permintaan gagal diproses.");
      }
      window.location.reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Permintaan gagal diproses."); }
    finally { setBusy(""); }
  }

  async function copyText(value: string, affiliateId: string) {
    try {
      setError("");
      await navigator.clipboard.writeText(value);
      setCopiedAffiliateId(affiliateId);
      window.setTimeout(() => setCopiedAffiliateId((current) => current === affiliateId ? null : current), 1800);
    } catch {
      setError("Browser tidak mengizinkan penyalinan. Salin kode secara manual.");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="flex flex-col gap-2">
        <span className="flex items-center gap-2 text-sm font-bold text-brand-blue-deep"><Icon name="users" size={18} /> PROGRAM KEMITRAAN PESERTA</span>
        <h1 className="text-3xl font-bold tracking-tight">Sobat Aksara</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-muted">Ajak teman mengikuti jalur VIP menggunakan kode referral event. Referral tercatat setelah pembayaran berhasil diverifikasi panitia.</p>
      </header>
      {programs.length === 0 && <Card className="flex flex-col gap-2"><b>Program affiliate belum dibuka</b><p className="text-sm text-ink-muted">Cek kembali saat panitia membuka Sobat Aksara untuk event berikutnya.</p><Link href="/event" className="mt-2 inline-flex min-h-11 w-fit items-center rounded-full bg-brand-blue px-5 font-bold text-white">Lihat event</Link></Card>}
      {programs.map((program) => {
        const target = targets[program.id] ?? 50;
        const codeMode = codeModes[program.id] ?? "AUTO";
        const codeDraft = codeDrafts[program.id] ?? "";
        const estimate = calculateAffiliateEarnings(target, program.feeTiers, program.bonusTiers);
        const affiliate = program.affiliate;
        const confirmed = Boolean(program.isActive && affiliate?.code && affiliate.codeConfirmed && affiliate.codeActive);
        const applicationPending = program.application?.status === "PENDING";
        const approvedWithoutCode = program.isActive && program.application?.status === "APPROVED" && !affiliate?.codeConfirmed;
        return (
          <Card key={program.id} className="flex flex-col gap-5 p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-bold uppercase tracking-wide text-ink-muted">Event</p><h2 className="text-xl font-bold">{program.competition.name}</h2></div>
              <Badge tone={confirmed ? "lime" : "blue"}>{confirmed ? "Affiliate aktif" : "Program Sobat Aksara"}</Badge>
            </div>
            {!program.isActive && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink-muted">Program event ini sedang tidak menerima referral baru. Riwayat dan status pencairan tetap dapat dilihat.</p>}
            {!program.eligibleVip && !applicationPending && !affiliate && (
              <div className="flex flex-col gap-3 rounded-2xl border border-brand-blue/20 bg-brand-blue-soft/50 p-5">
                <h3 className="font-bold">Yuk, upgrade ke VIP dan jadi bagian dari Sobat Aksara!</h3>
                <p className="text-sm leading-relaxed">Ajak teman-temanmu berkompetisi, kumpulkan referral, dan dapatkan bonus menarik di event ini.</p>
                <Link href={`/event?eventId=${encodeURIComponent(program.competition.id)}&jenis=vip`} className="inline-flex min-h-11 w-fit items-center rounded-full bg-brand-blue px-5 font-bold text-white">Upgrade ke VIP</Link>
              </div>
            )}
            {program.eligibleVip && (!program.application || program.application.status === "REJECTED") && !affiliate && (
              <>
                <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
                  <section className="flex flex-col gap-3 rounded-2xl bg-canvas p-4">
                    <h3 className="font-bold">Cara kerja Sobat Aksara</h3>
                    <ol className="list-inside list-decimal space-y-2 text-sm leading-relaxed text-ink-muted">
                      <li>Peserta VIP event ini dapat mengajukan diri.</li><li>Admin memeriksa status VIP dan menyiapkan kode.</li><li>Bagikan kode kepada teman yang mendaftar VIP pada event yang sama.</li><li>Referral dihitung sesudah pembayaran diverifikasi dan tidak dibatalkan.</li><li>Penghasilan mengikuti tier fee dan bonus event.</li><li>Pencairan diajukan setelah minimal referral tercapai, event ditutup, dan verifikasi selesai.</li>
                    </ol>
                  </section>
                  <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
                    <h3 className="font-bold">Fee dan bonus</h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div><p className="mb-1 text-xs font-bold text-ink-muted">FEE</p>{program.feeTiers.map((tier) => <p key={`${tier.minimumReferrals}-${tier.maximumReferrals}`} className="text-sm">{tier.minimumReferrals}–{tier.maximumReferrals ?? "lebih"} referral: <b>{formatRupiah(Number(tier.amount))}</b></p>)}</div>
                      <div><p className="mb-1 text-xs font-bold text-ink-muted">BONUS PER REFERRAL</p>{program.bonusTiers.map((tier) => <p key={`${tier.minimumReferrals}-${tier.maximumReferrals}`} className="text-sm">{tier.minimumReferrals}–{tier.maximumReferrals ?? "lebih"}: <b>{formatRupiah(Number(tier.amount))}</b></p>)}</div>
                    </div>
                  </section>
                </div>
                <section className="flex flex-col gap-3 rounded-2xl bg-canvas p-4">
                  <div className="flex items-center justify-between gap-3"><h3 className="font-bold">Simulasi penghasilan</h3><span className="text-sm font-bold">{target} referral</span></div>
                  <input aria-label="Target jumlah referral" type="range" min="0" max="1000" value={target} onChange={(event) => setTargets((current) => ({ ...current, [program.id]: Number(event.target.value) }))} className="w-full accent-brand-blue" />
                  <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <p>Fee tier: <b>{formatRupiah(Number(estimate.feeAmount))}</b></p><p>Bonus tier: <b>{formatRupiah(Number(estimate.bonusPerReferral))}/referral</b></p><p>Total bonus: <b>{formatRupiah(Number(estimate.bonusAmount))}</b></p><p>Estimasi total: <b className="text-brand-blue-deep">{formatRupiah(Number(estimate.totalAmount))}</b></p>
                  </div><p className="text-xs text-ink-muted">Simulasi memakai tier saat ini dan tidak menambah saldo affiliate.</p>
                </section>
                <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-2xl text-sm text-ink-muted">Kode diberikan setelah pengajuan disetujui admin. Kamu harus sudah memiliki pendaftaran VIP aktif pada event ini.</p>
                  <div className="flex w-full flex-col gap-3 sm:max-w-sm">
                    <label className="flex flex-col gap-1 text-sm font-semibold">Jenis kode
                      <select value={codeMode} onChange={(event) => setCodeModes((current) => ({ ...current, [program.id]: event.target.value as "AUTO" | "CUSTOM" }))} className="h-11 rounded-xl border border-line bg-surface px-3">
                        <option value="AUTO">Buat otomatis</option><option value="CUSTOM">Ajukan kode custom</option>
                      </select>
                    </label>
                    {codeMode === "CUSTOM" && <label className="flex flex-col gap-1 text-sm font-semibold">Kode yang diajukan
                      <input value={codeDraft} onChange={(event) => setCodeDrafts((current) => ({ ...current, [program.id]: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 32) }))} minLength={5} maxLength={32} placeholder="Contoh: AKSARA2027" className="h-11 rounded-xl border border-line px-3 font-mono uppercase" />
                      <span className="text-xs font-normal text-ink-muted">5–32 huruf atau angka. Admin akan menyetujui atau menolak kode ini.</span>
                    </label>}
                    <Button variant="blue" disabled={busy === "apply" || (codeMode === "CUSTOM" && codeDraft.trim().length < 5)} onClick={() => void post({ action: "apply", competitionId: program.competition.id, codeMode, ...(codeMode === "CUSTOM" ? { requestedCode: codeDraft.trim() } : {}) })}>{busy === "apply" ? "Mengirim…" : "Daftar Sobat Aksara"}</Button>
                  </div>
                </div>
              </>
            )}
            {applicationPending && <div role="status" className="rounded-2xl border border-warning/30 bg-warning-soft p-5"><h3 className="font-bold">Menunggu Persetujuan Admin</h3><p className="mt-2 text-sm leading-relaxed">Pengajuan Sobat Aksara kamu sedang diperiksa. {program.application?.codeMode === "CUSTOM" ? `Kode custom ${program.application.requestedCode} juga menunggu pemeriksaan.` : "Kode otomatis akan dibuat setelah pengajuan disetujui."}</p></div>}
            {approvedWithoutCode && <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-5"><div role="status"><h3 className="font-bold">{program.application?.codeReviewStatus === "PENDING" ? "Kode custom menunggu konfirmasi" : program.application?.codeReviewStatus === "REJECTED" ? "Kode custom ditolak" : "Pengajuan disetujui"}</h3><p className="mt-2 text-sm">{program.application?.codeReviewStatus === "PENDING" ? `Admin sedang memeriksa kode ${program.application.requestedCode}.` : program.application?.codeReviewStatus === "REJECTED" ? (program.application.codeReviewNote || "Kamu bisa mengajukan kode lain atau memakai kode otomatis.") : "Pilih kode custom atau buat kode otomatis."}</p></div>
                {affiliate && program.application?.codeReviewStatus !== "PENDING" && <div className="flex flex-col gap-2 sm:max-w-sm"><label className="flex flex-col gap-1 text-sm font-semibold">Jenis kode<select value={codeMode} onChange={(event) => setCodeModes((current) => ({ ...current, [program.id]: event.target.value as "AUTO" | "CUSTOM" }))} className="h-11 rounded-xl border border-line bg-surface px-3"><option value="AUTO">Buat otomatis</option><option value="CUSTOM">Ajukan kode custom</option></select></label>{codeMode === "CUSTOM" && <input aria-label="Kode custom baru" value={codeDraft} onChange={(event) => setCodeDrafts((current) => ({ ...current, [program.id]: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 32) }))} minLength={5} maxLength={32} placeholder="5–32 huruf atau angka" className="h-11 rounded-xl border border-line px-3 font-mono uppercase"/>}<Button variant="blue" disabled={busy === "requestCode" || (codeMode === "CUSTOM" && codeDraft.trim().length < 5)} onClick={() => void post({ action: "requestCode", affiliateId: affiliate.id, codeMode, ...(codeMode === "CUSTOM" ? { requestedCode: codeDraft.trim() } : {}) })}>{busy === "requestCode" ? "Mengirim…" : codeMode === "CUSTOM" ? "Ajukan kode custom" : "Buat kode otomatis"}</Button></div>}
              </div>}
            {confirmed && affiliate && (
              <div className="flex flex-col gap-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat label="Kode referral" value={affiliate.code!} />
                  <Stat label="VIP lunas · referral valid" value={String(affiliate.validCount)} />
                  <Stat label="Menunggu pembayaran/verifikasi" value={String(affiliate.pendingCount)} />
                  <Stat label="Bergabung" value={new Date(affiliate.joinedAt).toLocaleDateString("id-ID")} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => void copyText(affiliate.code!, affiliate.id)}>{copiedAffiliateId === affiliate.id ? <span className="inline-flex items-center gap-2"><Icon name="check" size={16} /><span className="animate-bounce">Tersalin!</span></span> : "Salin kode"}</Button>
                  <Button variant="blue" onClick={() => { const text = `Daftar VIP ${program.competition.name} pakai kode ${affiliate.code}`; if (navigator.share) void navigator.share({ title: "Sobat Aksara", text }); else void copyText(text, affiliate.id); }}>Bagikan kode</Button>
                  {program.whatsappGroupUrl && <a href={program.whatsappGroupUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-bold">Grup WhatsApp</a>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat label="Fee tier" value={formatRupiah(Number(affiliate.feeAmount))} />
                  <Stat label="Bonus per referral" value={formatRupiah(Number(affiliate.bonusPerReferral))} />
                  <Stat label="Total bonus" value={formatRupiah(Number(affiliate.bonusAmount))} />
                  <Stat label="Total penghasilan" value={formatRupiah(Number(affiliate.totalEarnings))} />
                  <Stat label="Saldo beku" value={formatRupiah(Number(affiliate.frozenBalance))} />
                  <Stat label="Siap dicairkan" value={formatRupiah(Number(affiliate.availableBalance))} />
                  <Stat label="Sudah dibayarkan" value={formatRupiah(Number(affiliate.paidAmount))} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-canvas p-4">
                  <p className="text-sm text-ink-muted">Pencairan memerlukan minimal {program.minimumPayoutReferrals} referral valid, event sudah ditutup, dan semua verifikasi selesai.</p>
                  <Button variant="blue" disabled={!affiliate.canPayout || busy === "payout"} onClick={() => void post({ action: "payout", affiliateId: affiliate.id })}>{busy === "payout" ? "Mengajukan…" : "Ajukan pencairan"}</Button>
                </div>
                <section className="flex flex-col gap-3"><h3 className="font-bold">Referral masuk</h3>{affiliate.referrals.length === 0 ? <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted">Belum ada referral.</p> : <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[500px] text-left text-sm"><thead className="bg-canvas"><tr><th className="p-3">Peserta</th><th className="p-3">Status VIP/referral</th><th className="p-3">Tanggal</th></tr></thead><tbody>{affiliate.referrals.map((referral) => { const state = referral.status === "VALID" ? "VIP lunas · referral valid" : referral.paymentStatus === "PAID" ? "VIP lunas · pembaruan referral diproses" : `${statusText[referral.status] ?? referral.status} · ${referral.paymentStatus}`; return <tr key={referral.id} className="border-t border-line"><td className="p-3">{referral.name}</td><td className="p-3">{state}</td><td className="p-3">{new Date(referral.createdAt).toLocaleDateString("id-ID")}</td></tr>; })}</tbody></table></div>}</section>
                <section className="flex flex-col gap-3"><h3 className="font-bold">Riwayat pencairan</h3>{affiliate.payouts.length === 0 ? <p className="text-sm text-ink-muted">Belum ada pengajuan pencairan.</p> : affiliate.payouts.map((payout) => <div key={payout.id} className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span>{new Date(payout.requestedAt).toLocaleDateString("id-ID")} · {payout.status}</span><b>{formatRupiah(Number(payout.amount))}</b></div>{payout.history.map((entry, index) => <p key={`${payout.id}-${index}`} className="text-xs text-ink-muted">{new Date(entry.createdAt).toLocaleString("id-ID")} · {entry.fromStatus ? `${entry.fromStatus} → ` : ""}{entry.toStatus}{entry.note ? ` · ${entry.note}` : ""}</p>)}{payout.paymentNote && <span className="text-ink-muted">{payout.paymentNote}</span>}</div>)}</section>
                <section className="flex flex-col gap-3"><h3 className="font-bold">Riwayat fee dan bonus</h3>{affiliate.earningHistory.length === 0 ? <p className="text-sm text-ink-muted">Belum ada penghasilan terverifikasi.</p> : <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-canvas"><tr><th className="p-3">Tanggal</th><th className="p-3">Referral valid</th><th className="p-3">Fee</th><th className="p-3">Tarif bonus</th><th className="p-3">Total</th></tr></thead><tbody>{affiliate.earningHistory.map((earning) => <tr key={earning.id} className="border-t border-line"><td className="p-3">{new Date(earning.createdAt).toLocaleDateString("id-ID")}</td><td className="p-3">{earning.validReferralCount}</td><td className="p-3">{formatRupiah(Number(earning.feeAmount))}</td><td className="p-3">{formatRupiah(Number(earning.bonusPerReferral))}</td><td className="p-3 font-bold">{formatRupiah(Number(earning.totalAmount))}</td></tr>)}</tbody></table></div>}</section>
              </div>
            )}
          </Card>
        );
      })}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-line p-3"><span className="text-xs font-semibold text-ink-muted">{label}</span><b className="break-words text-sm">{value}</b></div>;
}

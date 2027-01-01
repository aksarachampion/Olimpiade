"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { PageHeader } from "@/components/layout/page-header";
import { formatRupiah } from "@/lib/sample/event";
import { readJson } from "@/lib/read-json";

 type Tier = { minimumReferrals: number; maximumReferrals: number | null; amount: string };
 type Program = { id: string; competitionId: string; name: string; referralDiscount: string; minimumPayoutReferrals: number; whatsappGroupUrl: string | null; isActive: boolean; configVersion: number; feeTiers: Array<{ minimumReferrals: number; maximumReferrals: number | null; feeAmount: string }>; bonusTiers: Array<{ minimumReferrals: number; maximumReferrals: number | null; bonusPerReferral: string }> };
 type Data = {
  competitions: Array<{ id: string; name: string; status: string }>;
  programs: Program[];
  applications: Array<{ id: string; status: string; submittedAt: string | Date; reviewNote: string | null; programId: string; event: string; email: string; name: string; vipActive: boolean; codeMode: "AUTO" | "CUSTOM"; requestedCode: string | null; codeReviewStatus: string; codeReviewNote: string | null }>;
  affiliates: Array<{ id: string; programId: string; status: string; joinedAt: string; event: string; email: string; name: string; code: string | null; codeConfirmed: boolean; codeActive: boolean; validCount: number; fee: string; bonus: string; total: string; pending: number }>;
  referrals: Array<{ id: string; programId: string; status: string; event: string; owner: string; code: string; buyer: string; amount: string; discount: string; paymentStatus: string; registrationStatus: string; createdAt: string | Date }>;
  payouts: Array<{ id: string; programId: string; status: string; amount: string; requestedAt: string | Date; paidAt: string | Date | null; paymentNote: string | null; proofKey: string | null; event: string; name: string; email: string; affiliateId: string; history: Array<{ fromStatus: string | null; toStatus: string; note: string | null; createdAt: string | Date }> }>;
};
const tabs = ["Ringkasan", "Pengajuan", "Affiliate & kode", "Referral", "Pencairan", "Pengaturan"] as const;
type Tab = typeof tabs[number];
const initialCfg = { programId: "", name: "", referralDiscount: "5000", minimumPayoutReferrals: "5", whatsappGroupUrl: "", isActive: false, feeTiers: [] as Tier[], bonusTiers: [] as Tier[] };
const configFor = (program: Program) => ({
  programId: program.id,
  name: program.name,
  referralDiscount: program.referralDiscount,
  minimumPayoutReferrals: String(program.minimumPayoutReferrals),
  whatsappGroupUrl: program.whatsappGroupUrl ?? "",
  isActive: program.isActive,
  feeTiers: program.feeTiers.map((tier) => ({ minimumReferrals: tier.minimumReferrals, maximumReferrals: tier.maximumReferrals, amount: tier.feeAmount })),
  bonusTiers: program.bonusTiers.map((tier) => ({ minimumReferrals: tier.minimumReferrals, maximumReferrals: tier.maximumReferrals, amount: tier.bonusPerReferral })),
});

export function AffiliateManager() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState<Tab>("Ringkasan");
  const [eventFilter, setEventFilter] = useState("all");
  const [programId, setProgramId] = useState("");
  const [createEventId, setCreateEventId] = useState("");
  const [cfg, setCfg] = useState(initialCfg);
  const [payoutNote, setPayoutNote] = useState<Record<string, string>>({});
  const [referralFilter, setReferralFilter] = useState("all");
  const [payoutFilter, setPayoutFilter] = useState("all");

  const load = async () => {
    try {
      const response = await fetch("/api/admin/affiliate", { cache: "no-store" });
      const body = await readJson<Data & { error?: unknown }>(response);
      if (!response.ok) throw new Error("Gagal memuat data affiliate.");
      setData(body);
      const selected = body.programs.find((program) => program.id === programId) ?? body.programs[0];
      setProgramId(selected?.id ?? "");
      setCfg(selected ? configFor(selected) : initialCfg);
      setCreateEventId((current) => current || body.competitions.find((competition) => !body.programs.some((program) => program.competitionId === competition.id))?.id || "");
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal memuat data affiliate."); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  // The initial request is deliberately deferred until after the first paint.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedProgram = data?.programs.find((program) => program.id === programId);
  const updateProgram = (nextId: string) => {
    setProgramId(nextId);
    const program = data?.programs.find((item) => item.id === nextId);
    setCfg(program ? configFor(program) : initialCfg);
  };

  async function act(body: Record<string, unknown>, okMessage = "Perubahan tersimpan.") {
    const key = String(body.action ?? "action");
    setBusy(key); setError("");
    try {
      const response = await fetch("/api/admin/affiliate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await readJson<{ error?: unknown }>(response);
      if (!response.ok) {
        const api = result.error as { message?: string } | string | undefined;
        throw new Error(typeof api === "string" ? api : api?.message ?? "Perubahan gagal disimpan.");
      }
      await load();
      setError("");
      if (okMessage) window.alert(okMessage);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan gagal disimpan."); }
    finally { setBusy(""); }
  }

  const visibleProgramIds = useMemo(() => new Set((data?.programs ?? []).filter((program) => eventFilter === "all" || program.competitionId === eventFilter).map((program) => program.id)), [data, eventFilter]);
  const applications = (data?.applications ?? []).filter((application) => visibleProgramIds.has(application.programId));
  const affiliates = (data?.affiliates ?? []).filter((affiliate) => visibleProgramIds.has(affiliate.programId));
  const referrals = (data?.referrals ?? []).filter((referral) => visibleProgramIds.has(referral.programId));
  const payouts = (data?.payouts ?? []).filter((payout) => visibleProgramIds.has(payout.programId));
  const filteredReferrals = referrals.filter((referral) => referralFilter === "all" || referral.status === referralFilter);
  const filteredPayouts = payouts.filter((payout) => payoutFilter === "all" || payout.status === payoutFilter);
  const stats = {
    active: affiliates.filter((affiliate) => affiliate.status === "ACTIVE").length,
    applications: applications.filter((application) => application.status === "PENDING").length,
    valid: referrals.filter((referral) => referral.status === "VALID").length,
    pending: referrals.filter((referral) => referral.status === "WAITING_PAYMENT" || referral.status === "WAITING_VERIFICATION").length,
    fees: affiliates.reduce((sum, affiliate) => sum + Number(affiliate.fee), 0),
    bonus: affiliates.reduce((sum, affiliate) => sum + Number(affiliate.bonus), 0),
    unpaid: affiliates.reduce((sum, affiliate) => sum + Math.max(0, Number(affiliate.total) - payouts.filter((payout) => payout.affiliateId === affiliate.id && payout.status === "PAID").reduce((paid, payout) => paid + Number(payout.amount), 0)), 0),
    payouts: payouts.filter((payout) => payout.status === "REQUESTED").length,
    paid: payouts.filter((payout) => payout.status === "PAID").reduce((sum, payout) => sum + Number(payout.amount), 0),
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Affiliate" subtitle="Kelola Sobat Aksara, kode referral, pendapatan, dan pencairan per event." showBack={false} />
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{error}</p>}
      {loading && <p className="rounded-2xl bg-canvas p-5 text-sm text-ink-muted">Memuat data affiliate…</p>}
      {!loading && data && <>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="affiliate-event-filter" className="text-sm font-semibold">Filter event</label>
          <select id="affiliate-event-filter" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)} className="h-11 min-w-56 rounded-xl border border-line bg-surface px-3 text-sm">
            <option value="all">Semua event</option>{data.programs.map((program) => <option key={program.id} value={program.competitionId}>{program.name}</option>)}
          </select>
          {tab === "Pengaturan" && data.competitions.some((competition) => !data.programs.some((program) => program.competitionId === competition.id)) && <div className="ml-auto flex gap-2"><select value={createEventId} onChange={(event) => setCreateEventId(event.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm">{data.competitions.filter((competition) => !data.programs.some((program) => program.competitionId === competition.id)).map((competition) => <option key={competition.id} value={competition.id}>{competition.name}</option>)}</select><Button variant="blue" disabled={!createEventId || busy === "createProgram"} onClick={() => void act({ action: "createProgram", competitionId: createEventId }, "Program dibuat. Atur dan aktifkan program saat siap.")}>Buat program</Button></div>}
        </div>
        <nav aria-label="Modul affiliate" className="flex gap-2 overflow-x-auto border-b border-line pb-2">{tabs.map((item) => <button key={item} type="button" aria-current={tab === item ? "page" : undefined} onClick={() => setTab(item)} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-bold ${tab === item ? "bg-brand-blue text-white" : "bg-canvas text-ink-muted"}`}>{item}</button>)}</nav>
        {tab === "Ringkasan" && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Stat label="Affiliate aktif" value={stats.active} /><Stat label="Pengajuan baru" value={stats.applications} /><Stat label="Referral valid" value={stats.valid} /><Stat label="Menunggu verifikasi" value={stats.pending} /><Stat label="Total fee" value={formatRupiah(stats.fees)} /><Stat label="Total bonus" value={formatRupiah(stats.bonus)} /><Stat label="Saldo belum dicairkan" value={formatRupiah(stats.unpaid)} /><Stat label="Pengajuan pencairan" value={stats.payouts} /><Stat label="Sudah dibayarkan" value={formatRupiah(stats.paid)} /></div>}
        {tab === "Pengajuan" && <Card className="flex flex-col gap-3"><h2 className="font-bold">Pengajuan Sobat Aksara</h2>{applications.length === 0 ? <Empty /> : applications.map((application) => <div key={application.id} className="flex flex-col gap-3 rounded-xl border border-line p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><b>{application.name}</b><p className="text-sm text-ink-muted">{application.email} · {application.event} · {new Date(application.submittedAt).toLocaleDateString("id-ID")}</p><p className="text-xs">Status VIP: {application.vipActive ? "Aktif dan sudah dibayar" : "Tidak aktif"}</p><p className="mt-1 text-sm">Pilihan kode: <b>{application.codeMode === "CUSTOM" ? `Custom · ${application.requestedCode}` : "Auto generate"}</b></p><Badge tone={application.status === "PENDING" ? "blue" : application.status === "APPROVED" ? "lime" : "blue"}>{application.status}</Badge></div>{application.status === "PENDING" && <div className="flex gap-2"><Button variant="blue" disabled={busy === "reviewApplication" || !application.vipActive} onClick={() => void act({ action: "reviewApplication", applicationId: application.id, decision: "APPROVED", note: "Persyaratan VIP diverifikasi." }, application.codeMode === "AUTO" ? "Pengajuan disetujui dan kode otomatis diaktifkan." : "Pengajuan disetujui; kode custom menunggu konfirmasi.")}>Setujui</Button><Button variant="outline" disabled={busy === "reviewApplication"} onClick={() => void act({ action: "reviewApplication", applicationId: application.id, decision: "REJECTED", note: "Pengajuan belum dapat disetujui." })}>Tolak</Button></div>}</div>{application.status === "APPROVED" && application.codeMode === "CUSTOM" && application.codeReviewStatus === "PENDING" && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas p-3"><p className="mr-auto text-sm">Konfirmasi kode <b className="font-mono">{application.requestedCode}</b> untuk event ini. Kode dicek unik sebelum aktif.</p><Button variant="blue" disabled={busy === "reviewCustomCode"} onClick={() => void act({ action: "reviewCustomCode", applicationId: application.id, decision: "APPROVED", note: "Kode custom unik dan disetujui." }, "Kode custom disetujui dan aktif.")}>Ya, setujui kode</Button><Button variant="outline" disabled={busy === "reviewCustomCode"} onClick={() => void act({ action: "reviewCustomCode", applicationId: application.id, decision: "REJECTED", note: "Kode custom tidak dapat disetujui." }, "Kode custom ditolak; peserta dapat mengajukan kode lain.")}>Tidak, tolak kode</Button></div>}{application.status === "APPROVED" && application.codeReviewStatus === "REJECTED" && <p className="text-sm text-danger">Kode custom ditolak. Peserta dapat mengajukan pilihan kode baru.</p>}</div>)}</Card>}
        {tab === "Affiliate & kode" && <Card className="flex flex-col gap-3"><h2 className="font-bold">Affiliate dan kode per event</h2>{affiliates.length === 0 ? <Empty /> : affiliates.map((affiliate) => <div key={affiliate.id} className="grid gap-3 rounded-xl border border-line p-4 lg:grid-cols-[1fr_auto_auto]"><div><b>{affiliate.name}</b><p className="text-sm text-ink-muted">{affiliate.email} · {affiliate.event}</p><p className="mt-1 text-xs">VIP lunas · referral valid: {affiliate.validCount} · Menunggu pembayaran/verifikasi: {affiliate.pending}</p><p className="text-xs">Fee {formatRupiah(Number(affiliate.fee))} · Bonus {formatRupiah(Number(affiliate.bonus))}</p></div><div className="flex flex-wrap items-center gap-2">{affiliate.code ? <><span className="rounded-lg bg-canvas px-3 py-2 font-mono text-sm font-bold">{affiliate.code}</span>{affiliate.codeConfirmed ? <Badge tone={affiliate.codeActive ? "lime" : "blue"}>{affiliate.codeActive ? "Kode aktif" : "Kode nonaktif"}</Badge> : <Button variant="blue" onClick={() => void act({ action: "confirmCode", affiliateId: affiliate.id }, "Kode dikonfirmasi dan bisa digunakan.")}>Konfirmasi kode lama</Button>}</> : <Badge tone="blue">Kode custom menunggu konfirmasi di tab Pengajuan</Badge>}</div><Button variant="outline" onClick={() => void act({ action: "toggleAffiliate", affiliateId: affiliate.id, isActive: affiliate.status !== "ACTIVE" })}>{affiliate.status === "ACTIVE" ? "Nonaktifkan affiliate" : "Aktifkan affiliate"}</Button></div>)}</Card>}
        {tab === "Referral" && <Card className="flex flex-col gap-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">Monitoring referral</h2><select aria-label="Filter status referral" value={referralFilter} onChange={(event) => setReferralFilter(event.target.value)} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"><option value="all">Semua status</option><option value="WAITING_PAYMENT">Menunggu pembayaran</option><option value="WAITING_VERIFICATION">Menunggu verifikasi</option><option value="VALID">Valid</option><option value="CANCELLED">Dibatalkan</option><option value="REVERSED">Dikembalikan</option></select></div>{filteredReferrals.length === 0 ? <Empty /> : <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-canvas"><tr>{["Affiliate", "Kode", "Peserta", "Event", "Nominal", "Diskon", "Pembayaran", "Referral", "Tindakan"].map((heading) => <th key={heading} className="p-3">{heading}</th>)}</tr></thead><tbody>{filteredReferrals.map((referral) => <tr key={referral.id} className="border-t border-line"><td className="p-3">{referral.owner}</td><td className="p-3 font-mono">{referral.code}</td><td className="p-3">{referral.buyer}</td><td className="p-3">{referral.event}</td><td className="p-3">{formatRupiah(Number(referral.amount))}</td><td className="p-3">{formatRupiah(Number(referral.discount))}</td><td className="p-3">{referral.paymentStatus}</td><td className="p-3">{referral.status}</td><td className="p-3">{referral.status === "VALID" ? <Button variant="outline" onClick={() => { if (window.confirm("Catat referral ini sebagai pembayaran dikembalikan? Saldo affiliate akan disesuaikan.")) void act({ action: "resolveReferral", referralId: referral.id, decision: "REVERSED", note: "Pembayaran referral dikembalikan; saldo disesuaikan." }); }}>Catat refund</Button> : referral.status === "WAITING_PAYMENT" || referral.status === "WAITING_VERIFICATION" ? <Button variant="outline" onClick={() => void act({ action: "resolveReferral", referralId: referral.id, decision: "CANCELLED", note: "Transaksi referral dibatalkan admin." })}>Batalkan</Button> : "—"}</td></tr>)}</tbody></table></div>}</Card>}
        {tab === "Pencairan" && <Card className="flex flex-col gap-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">Manajemen pencairan</h2><select aria-label="Filter status pencairan" value={payoutFilter} onChange={(event) => setPayoutFilter(event.target.value)} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"><option value="all">Semua status</option><option value="REQUESTED">Menunggu</option><option value="APPROVED">Disetujui</option><option value="REJECTED">Ditolak</option><option value="PAID">Sudah dibayar</option></select></div>{filteredPayouts.length === 0 ? <Empty /> : filteredPayouts.map((payout) => <div key={payout.id} className="flex flex-col gap-3 rounded-xl border border-line p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{payout.name}</b><p className="text-sm text-ink-muted">{payout.email} · {payout.event}</p><p className="text-xs text-ink-muted">Diajukan {new Date(payout.requestedAt).toLocaleString("id-ID")}</p></div><div className="text-right"><Badge tone={payout.status === "PAID" ? "lime" : "blue"}>{payout.status}</Badge><p className="mt-1 font-bold">{formatRupiah(Number(payout.amount))}</p></div></div>{payout.history.map((entry, index) => <p key={`${payout.id}-${index}`} className="text-xs text-ink-muted">{new Date(entry.createdAt).toLocaleString("id-ID")} · {entry.fromStatus ? `${entry.fromStatus} → ` : ""}{entry.toStatus}{entry.note ? ` · ${entry.note}` : ""}</p>)}{payout.paymentNote && <p className="rounded-lg bg-canvas p-3 text-sm">Catatan: {payout.paymentNote}</p>}{payout.status === "REQUESTED" && <div className="flex flex-wrap gap-2"><Button variant="blue" onClick={() => void act({ action: "reviewPayout", payoutId: payout.id, decision: "APPROVED", note: payoutNote[payout.id] || "Saldo dan referral sudah diperiksa." })}>Setujui</Button><Button variant="outline" onClick={() => void act({ action: "reviewPayout", payoutId: payout.id, decision: "REJECTED", note: payoutNote[payout.id] || "Pengajuan perlu diperbaiki." })}>Tolak</Button><input aria-label="Catatan pencairan" placeholder="Catatan admin" value={payoutNote[payout.id] ?? ""} onChange={(event) => setPayoutNote((current) => ({ ...current, [payout.id]: event.target.value }))} className="h-10 min-w-48 flex-1 rounded-xl border border-line px-3 text-sm"/></div>}{payout.status === "APPROVED" && <div className="flex flex-wrap gap-2"><input aria-label="Catatan bukti pembayaran" placeholder="Catatan atau referensi bukti transfer" value={payoutNote[payout.id] ?? ""} onChange={(event) => setPayoutNote((current) => ({ ...current, [payout.id]: event.target.value }))} className="h-10 min-w-48 flex-1 rounded-xl border border-line px-3 text-sm"/><Button variant="blue" onClick={() => void act({ action: "payPayout", payoutId: payout.id, note: payoutNote[payout.id] || "Pembayaran telah dilakukan dan dicatat admin." }, "Pencairan dicatat sudah dibayar.")}>Catat sudah dibayar</Button></div>}</div>)}</Card>}
        {tab === "Pengaturan" && <Card className="flex flex-col gap-4"><h2 className="font-bold">Pengaturan program per event</h2>{data.programs.length === 0 ? <Empty text="Buat program untuk event terlebih dahulu." /> : <>
          <label className="flex flex-col gap-1 text-sm font-semibold">Program<select value={programId} onChange={(event) => updateProgram(event.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3">{data.programs.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
          {selectedProgram && <>
            <div className="grid gap-3 sm:grid-cols-2"><label className="flex flex-col gap-1 text-sm font-semibold">Nama program<input value={cfg.name} onChange={(event) => setCfg((current) => ({ ...current, name: event.target.value }))} className="h-11 rounded-xl border border-line px-3"/></label><label className="flex flex-col gap-1 text-sm font-semibold">Link grup WhatsApp<input type="url" value={cfg.whatsappGroupUrl} onChange={(event) => setCfg((current) => ({ ...current, whatsappGroupUrl: event.target.value }))} placeholder="https://chat.whatsapp.com/..." className="h-11 rounded-xl border border-line px-3"/></label><label className="flex flex-col gap-1 text-sm font-semibold">Diskon referral (rupiah)<input type="number" min="0" value={cfg.referralDiscount} onChange={(event) => setCfg((current) => ({ ...current, referralDiscount: event.target.value }))} className="h-11 rounded-xl border border-line px-3"/></label><label className="flex flex-col gap-1 text-sm font-semibold">Minimal referral pencairan<input type="number" min="1" value={cfg.minimumPayoutReferrals} onChange={(event) => setCfg((current) => ({ ...current, minimumPayoutReferrals: event.target.value }))} className="h-11 rounded-xl border border-line px-3"/></label></div>
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={cfg.isActive} onChange={(event) => setCfg((current) => ({ ...current, isActive: event.target.checked }))}/>Program aktif untuk peserta</label>
            <TierEditor title="Tier fee" tiers={cfg.feeTiers} setTiers={(feeTiers) => setCfg((current) => ({ ...current, feeTiers }))}/><TierEditor title="Tier bonus per referral" tiers={cfg.bonusTiers} setTiers={(bonusTiers) => setCfg((current) => ({ ...current, bonusTiers }))}/>
            <p className="text-xs text-ink-muted">Rentang harus berurutan dari 1 dan tier terakhir memakai batas atas kosong. Perubahan disimpan sebagai versi konfigurasi baru, tanpa mengubah snapshot penghasilan yang sudah tercatat.</p>
            <Button variant="blue" disabled={busy === "saveProgram"} onClick={() => void act({ action: "saveProgram", ...cfg, referralDiscount: Number(cfg.referralDiscount), minimumPayoutReferrals: Number(cfg.minimumPayoutReferrals) })}>Simpan konfigurasi</Button>
          </>}
        </>}</Card>}
      </>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) { return <Card className="flex flex-col gap-1"><span className="text-xs font-semibold text-ink-muted">{label}</span><b className="text-xl">{value}</b></Card>; }
function Empty({ text = "Belum ada data." }: { text?: string }) { return <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted">{text}</p>; }
function TierEditor({ title, tiers, setTiers }: { title: string; tiers: Tier[]; setTiers: (tiers: Tier[]) => void }) {
  return <section className="flex flex-col gap-2"><h3 className="font-bold">{title}</h3><div className="flex flex-col gap-2">{tiers.map((tier, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_1.2fr_auto]"><label className="flex flex-col gap-1 text-xs text-ink-muted">Dari referral<input type="number" min="1" value={tier.minimumReferrals} onChange={(event) => setTiers(tiers.map((item, i) => i === index ? { ...item, minimumReferrals: Number(event.target.value) } : item))} className="h-10 rounded-lg border border-line px-2 text-sm text-ink"/></label><label className="flex flex-col gap-1 text-xs text-ink-muted">Sampai (kosong = tanpa batas)<input type="number" min={tier.minimumReferrals} value={tier.maximumReferrals ?? ""} onChange={(event) => setTiers(tiers.map((item, i) => i === index ? { ...item, maximumReferrals: event.target.value ? Number(event.target.value) : null } : item))} className="h-10 rounded-lg border border-line px-2 text-sm text-ink"/></label><label className="flex flex-col gap-1 text-xs text-ink-muted">Nominal rupiah<input type="number" min="0" value={tier.amount} onChange={(event) => setTiers(tiers.map((item, i) => i === index ? { ...item, amount: event.target.value } : item))} className="h-10 rounded-lg border border-line px-2 text-sm text-ink"/></label><Button variant="outline" className="self-end" disabled={tiers.length === 1} onClick={() => setTiers(tiers.filter((_, i) => i !== index))}>Hapus</Button></div>)}</div><Button variant="outline" className="self-start" disabled={tiers.length >= 20} onClick={() => setTiers([...tiers, { minimumReferrals: (tiers.at(-1)?.maximumReferrals ?? tiers.at(-1)?.minimumReferrals ?? 0) + 1, maximumReferrals: null, amount: "0" }])}>Tambah tier</Button></section>;
}

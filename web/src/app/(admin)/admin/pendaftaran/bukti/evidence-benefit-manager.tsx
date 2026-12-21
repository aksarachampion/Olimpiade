"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminButton, AdminStat, SidePanel, StatusPill } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { FilePicker } from "@/components/ui/file-picker";
import { readJson } from "@/lib/read-json";
import { KisiManager } from "./kisi-manager";

type EvidenceStatus = "SUBMITTED" | "APPROVED" | "REJECTED";
type EvidenceRow = {
  id: string;
  status: EvidenceStatus;
  createdAt: string;
  reviewNote: string | null;
  fileKey: string | null;
  fileKeys: string[];
  freeRequirement: { id: string; title: string; minFiles: number };
  registration: {
    id: string;
    status: string;
    fullNameSnapshot: string;
    competition: { id: string; name: string };
    user: { id: string; email: string };
  };
};
type EvidenceDetail = {
  id: string;
  title: string;
  description: string | null;
  minFiles: number;
  status: EvidenceStatus;
  reviewNote: string | null;
  fileIndexes: number[];
  registration: {
    id: string;
    status: string;
    fullNameSnapshot: string;
    schoolNameSnapshot: string;
    competition: { id: string; name: string };
    user: { email: string; profile: { whatsappNumber: string; schoolName: string; educationLevel: { name: string } | null } | null };
  };
  history: Array<{
    id: string;
    action: string;
    previousStatus: EvidenceStatus | null;
    status: EvidenceStatus | null;
    note: string | null;
    fileCount: number;
    createdAt: string;
    actor: { name: string; email: string; role: string } | null;
  }>;
};
type RequirementOption = { id: string; title: string; competitionId: string; competition: { name: string } };
type MaterialEvent = { id: string; name: string; hasMaterial: boolean; granted: number; waiting: number };
type CompetitionOption = { id: string; name: string; vipMaterialFileKey?: string | null };
type VipBenefit = {
  id: string;
  ordinal: number;
  eligible: boolean;
  accessStatus: "NOT_ELIGIBLE" | "WAITING_MATERIAL" | "GRANTED" | "REVOKED";
  grantedAt: string | null;
  user: { id: string; name: string; email: string };
  registration: { id: string; activatedAt: string | null; competition: { id: string; name: string } };
};

const inputClass = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-brand-blue";
const statusLabel: Record<EvidenceStatus, string> = { SUBMITTED: "Menunggu tinjauan", APPROVED: "Disetujui", REJECTED: "Perlu perbaikan" };
const accessLabel: Record<VipBenefit["accessStatus"], string> = {
  NOT_ELIGIBLE: "Di luar kuota",
  WAITING_MATERIAL: "Menunggu materi",
  GRANTED: "Akses diberikan",
  REVOKED: "Akses dicabut",
};
const dateTime = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export function EvidenceBenefitManager() {
  const [tab, setTab] = useState<"evidence" | "kisi" | "vip">("evidence");
  const [status, setStatus] = useState<EvidenceStatus | "ALL">("SUBMITTED");
  const [q, setQ] = useState("");
  const [competitionId, setCompetitionId] = useState("");
  const [requirementId, setRequirementId] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [requirements, setRequirements] = useState<RequirementOption[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<EvidenceDetail | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [decision, setDecision] = useState<"" | "APPROVE" | "REJECT">("");
  const [reviewSuccess, setReviewSuccess] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [vipView, setVipView] = useState<"true" | "false">("true");
  const [vipSearch, setVipSearch] = useState("");
  const [vipPage, setVipPage] = useState(1);
  const [vipRows, setVipRows] = useState<VipBenefit[]>([]);
  const [vipTotal, setVipTotal] = useState(0);
  const [vipCount, setVipCount] = useState({ total: 0, quota: 300, remaining: 300 });
  const [materialCompetitionId, setMaterialCompetitionId] = useState("");
  const [materialFile, setMaterialFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [materialEvents, setMaterialEvents] = useState<MaterialEvent[]>([]);
  const [materialMessage, setMaterialMessage] = useState("");
  const [materialVersion, setMaterialVersion] = useState(0);
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/vip/material", { cache: "no-store" })
      .then((response) => response.ok ? readJson<{ competitions: MaterialEvent[] }>(response) : null)
      .then((body) => {
        if (!alive || !body) return;
        setMaterialEvents(body.competitions);
        setMaterialCompetitionId((current) => current || (body.competitions.find((item: MaterialEvent) => item.granted + item.waiting > 0) ?? body.competitions[0])?.id || "");
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [materialVersion]);
  const materialEvent = materialEvents.find((item) => item.id === materialCompetitionId);

  useEffect(() => {
    const controller = new AbortController();
    const loadingTimer = window.setTimeout(() => setLoading(true), 0);
    const params = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (status !== "ALL") params.set("status", status);
    if (q.trim()) params.set("q", q.trim());
    if (competitionId) params.set("competitionId", competitionId);
    if (requirementId) params.set("requirementId", requirementId);
    fetch(`/api/admin/evidences?${params}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await readJson<{ evidences: EvidenceRow[]; total: number; requirements: RequirementOption[]; competitions: CompetitionOption[] }>(response);
        if (!response.ok) throw new Error(body.error?.message ?? "Bukti gagal dimuat.");
        return body;
      })
      .then((body) => {
        setError("");
        setRows(body.evidences);
        setTotal(body.total);
        setRequirements(body.requirements);
        setCompetitions(body.competitions);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== "AbortError") setError(cause.message);
      })
      .finally(() => setLoading(false));
    return () => {
      window.clearTimeout(loadingTimer);
      controller.abort();
    };
  }, [page, status, q, competitionId, requirementId, refresh]);

  useEffect(() => {
    if (tab !== "vip") return;
    const params = new URLSearchParams({ eligible: vipView, page: String(vipPage), pageSize: "25" });
    if (vipSearch.trim()) params.set("q", vipSearch.trim());
    fetch(`/api/admin/vip/early-registrants?${params}`)
      .then(async (response) => {
        const body = await readJson<{ rows: VipBenefit[]; total: number; totalVip: number; quota: number; remaining: number; competitions: MaterialEvent[] }>(response);
        if (!response.ok) throw new Error(body.error?.message ?? "Daftar benefit VIP gagal dimuat.");
        return body;
      })
      .then((body) => {
        setVipRows(body.rows);
        setVipTotal(body.total);
        setVipCount({ total: body.totalVip, quota: body.quota, remaining: body.remaining });
        setCompetitions(body.competitions);
        setMaterialCompetitionId((current) => current || (body.competitions.find((item: MaterialEvent) => item.granted + item.waiting > 0) ?? body.competitions[0])?.id || "");
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Daftar benefit VIP gagal dimuat."));
  }, [tab, vipView, vipPage, vipSearch, refresh]);

  const openEvidence = useCallback(async (id: string) => {
    setError("");
    try {
      const response = await fetch(`/api/admin/evidences/${id}`);
      const body = await readJson<{ evidence: EvidenceDetail }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Detail bukti gagal dimuat.");
      setSelected(body.evidence);
      setDecisionNote(body.evidence.reviewNote ?? "");
      setDecision("");
      setReviewSuccess("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Detail bukti gagal dimuat.");
    }
  }, []);

  const review = async () => {
    if (!selected) return;
    if (!decision) {
      setError("Pilih hasil verifikasi sebelum mengirim.");
      return;
    }
    if (decision === "REJECT" && decisionNote.trim().length < 5) {
      setError("Alasan penolakan minimal 5 karakter.");
      return;
    }
    setSavingReview(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/evidences/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, ...(decisionNote.trim() ? { note: decisionNote.trim() } : {}) }),
      });
      const body = await readJson(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Keputusan tidak tersimpan.");
      setReviewSuccess("Hasil verifikasi berhasil disimpan.");
      setSelected(null);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Keputusan tidak tersimpan.");
    } finally {
      setSavingReview(false);
    }
  };

  const uploadMaterial = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!materialFile || !materialCompetitionId) {
      setError("Pilih event dan file kisi-kisi PDF.");
      return;
    }
    setUploading(true);
    setError("");
    setMaterialMessage("");
    const form = new FormData();
    form.set("competitionId", materialCompetitionId);
    form.set("file", materialFile);
    try {
      const response = await fetch("/api/admin/vip/material", { method: "POST", body: form });
      const body = await readJson<{ eligibleBenefitsUpdated: number }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? "Materi gagal diunggah.");
      setMaterialFile(null);
      setPickerKey((value) => value + 1);
      setMaterialMessage(body.eligibleBenefitsUpdated > 0 ? `Kisi-kisi terkirim ke ${body.eligibleBenefitsUpdated} peserta VIP. Mereka dapat notifikasi dan bisa membukanya di menu Kompetisi Saya.` : "Materi tersimpan. Peserta VIP penerima benefit berikutnya otomatis mendapat akses.");
      setMaterialVersion((value) => value + 1);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Materi gagal diunggah.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <PageHeader title="Verifikasi Bukti & Benefit VIP" subtitle="Tinjau bukti peserta Gratis, kelola kisi-kisi per mapel, dan benefit VIP." showBack={false} />
      {reviewSuccess && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success">{reviewSuccess}</p>}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Jenis pengelolaan">
        <button type="button" role="tab" aria-selected={tab === "evidence"} onClick={() => setTab("evidence")} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${tab === "evidence" ? "bg-brand-navy text-white" : "border border-line bg-surface text-ink"}`}>Bukti Gratis</button>
        <button type="button" role="tab" aria-selected={tab === "kisi"} onClick={() => setTab("kisi")} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${tab === "kisi" ? "bg-brand-navy text-white" : "border border-line bg-surface text-ink"}`}>Kisi-kisi per mapel</button>
        <button type="button" role="tab" aria-selected={tab === "vip"} onClick={() => setTab("vip")} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${tab === "vip" ? "bg-brand-navy text-white" : "border border-line bg-surface text-ink"}`}>Benefit VIP 300 (lama)</button>
      </div>

      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {tab === "kisi" ? (
        <KisiManager />
      ) : tab === "evidence" ? (
        <section className="flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-sm sm:p-5" aria-label="Antrean bukti pendaftaran Gratis">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Cari peserta
              <input className={inputClass} value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Nama, email, nomor pendaftaran" />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Status bukti
              <select className={inputClass} value={status} onChange={(event) => { setStatus(event.target.value as EvidenceStatus | "ALL"); setPage(1); }}>
                <option value="SUBMITTED">Menunggu tinjauan</option><option value="APPROVED">Disetujui</option><option value="REJECTED">Perlu perbaikan</option><option value="ALL">Semua</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Event
              <select className={inputClass} value={competitionId} onChange={(event) => { setCompetitionId(event.target.value); setPage(1); }}>
                <option value="">Semua event</option>{competitions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Jenis bukti
              <select className={inputClass} value={requirementId} onChange={(event) => { setRequirementId(event.target.value); setPage(1); }}>
                <option value="">Semua jenis</option>{requirements.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.competition.name}</option>)}
              </select>
            </label>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-line-soft">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-canvas text-xs text-ink-muted"><tr><th className="px-4 py-3">Peserta</th><th className="px-4 py-3">Event & bukti</th><th className="px-4 py-3">File</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Dikirim</th><th className="px-4 py-3">Aksi</th></tr></thead>
              <tbody>
                {rows.map((row) => <tr key={row.id} className="border-t border-line-soft">
                  <td className="px-4 py-3"><div className="font-semibold">{row.registration.fullNameSnapshot}</div><div className="text-xs text-ink-muted">{row.registration.user.email}</div></td>
                  <td className="px-4 py-3"><div>{row.registration.competition.name}</div><div className="text-xs text-ink-muted">{row.freeRequirement.title}</div></td>
                  <td className="px-4 py-3">{row.fileKeys.length || (row.fileKey ? 1 : 0)} / {row.freeRequirement.minFiles}</td>
                  <td className="px-4 py-3"><StatusPill status={row.status} label={statusLabel[row.status]} /></td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{dateTime(row.createdAt)}</td>
                  <td className="px-4 py-3"><AdminButton variant="secondary" onClick={() => void openEvidence(row.id)}>Buka bukti</AdminButton></td>
                </tr>)}
              </tbody>
            </table>
            {!loading && rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink-muted">Tidak ada bukti pada filter ini.</p>}
            {loading && <p className="px-4 py-4 text-sm text-ink-muted">Memuat bukti…</p>}
          </div>
          <div className="flex items-center justify-between text-sm text-ink-muted">
            <span>{total} bukti · halaman {page} / {Math.max(1, Math.ceil(total / 25))}</span>
            <div className="flex gap-2"><AdminButton disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Sebelumnya</AdminButton><AdminButton disabled={page * 25 >= total} onClick={() => setPage((value) => value + 1)}>Berikutnya</AdminButton></div>
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <AdminStat label="VIP aktif" value={vipCount.total} hint="Akun, dihitung unik" icon="user" tone="blue" />
            <AdminStat label="Kuota benefit" value={vipCount.quota} hint="Akun pertama" icon="star" tone="navy" />
            <AdminStat label="Sisa kuota" value={vipCount.remaining} hint="Benefit belum dialokasikan" icon="star" tone="green" />
          </div>
          <section className="flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-sm sm:p-5" aria-label="Benefit VIP 300 pertama">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <AdminButton variant={vipView === "true" ? "primary" : "secondary"} onClick={() => { setVipView("true"); setVipPage(1); }}>Penerima benefit</AdminButton>
                <AdminButton variant={vipView === "false" ? "primary" : "secondary"} onClick={() => { setVipView("false"); setVipPage(1); }}>Di luar kuota</AdminButton>
              </div>
              <input className={`${inputClass} max-w-sm`} value={vipSearch} onChange={(event) => { setVipSearch(event.target.value); setVipPage(1); }} placeholder="Cari nama atau email VIP" />
            </div>

            <form onSubmit={uploadMaterial} className="flex flex-col gap-4 rounded-2xl border border-line-soft bg-canvas p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="text-base font-bold">Materi kisi-kisi VIP</h3>
                  <p className="max-w-2xl text-[13px] leading-relaxed text-ink-muted">Unggah PDF kisi-kisi untuk satu event. Penerima benefit langsung mendapat notifikasi dan bisa membukanya di menu <b className="text-ink">Kompetisi Saya → Kisi-kisi VIP</b>. Mengunggah ulang akan mengganti materi lama.</p>
                </div>
                {materialEvent && (
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${materialEvent.hasMaterial ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
                    <span className="size-1.5 rounded-full bg-current" />
                    {materialEvent.hasMaterial ? `Terkirim ke ${materialEvent.granted} peserta` : `Belum ada materi${materialEvent.waiting ? ` · ${materialEvent.waiting} menunggu` : ""}`}
                  </span>
                )}
              </div>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,280px)_1fr]">
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Event
                    <select className={inputClass} value={materialCompetitionId} onChange={(event) => { setMaterialCompetitionId(event.target.value); setMaterialMessage(""); }} required>
                      <option value="">Pilih event</option>{materialEvents.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  {materialEvent?.hasMaterial && (
                    <a href={`/api/admin/vip/material?competitionId=${materialEvent.id}&file=1`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 self-start text-[13px] font-bold text-brand-blue-deep hover:underline dark:text-brand-blue">Lihat materi yang terpasang ↗</a>
                  )}
                </div>
                <FilePicker key={pickerKey} label="File PDF kisi-kisi" hint="Format PDF, maksimal 20 MB." accept="application/pdf" file={materialFile ?? undefined} onChange={(file) => { setMaterialFile(file ?? null); setMaterialMessage(""); }} buttonLabel="Pilih PDF" disabled={uploading} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
                <p className="text-xs text-ink-muted">File disimpan privat; hanya penerima benefit yang pembayarannya lunas yang bisa membukanya.</p>
                <AdminButton type="submit" variant="primary" disabled={uploading || !materialFile || !materialCompetitionId}>{uploading ? "Mengirim…" : materialEvent?.hasMaterial ? "Ganti & kirim ulang" : "Kirim ke peserta VIP"}</AdminButton>
              </div>
              {materialMessage && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success">{materialMessage}</p>}
            </form>

            <div className="overflow-x-auto rounded-2xl border border-line-soft">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-canvas text-xs text-ink-muted"><tr><th className="px-4 py-3">Urutan</th><th className="px-4 py-3">Peserta</th><th className="px-4 py-3">Event</th><th className="px-4 py-3">Akses</th><th className="px-4 py-3">Aktif</th></tr></thead>
                <tbody>{vipRows.map((row) => <tr key={row.id} className="border-t border-line-soft">
                  <td className="px-4 py-3 font-bold">#{row.ordinal}</td><td className="px-4 py-3"><div className="font-semibold">{row.user.name}</div><div className="text-xs text-ink-muted">{row.user.email}</div></td><td className="px-4 py-3">{row.registration.competition.name}</td><td className="px-4 py-3"><StatusPill status={row.accessStatus} label={accessLabel[row.accessStatus]} /></td><td className="px-4 py-3 text-xs text-ink-muted">{row.registration.activatedAt ? dateTime(row.registration.activatedAt) : "—"}</td>
                </tr>)}</tbody>
              </table>
              {vipRows.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink-muted">Belum ada data benefit untuk filter ini.</p>}
            </div>
            <div className="flex items-center justify-between text-sm text-ink-muted"><span>{vipTotal} akun · halaman {vipPage} / {Math.max(1, Math.ceil(vipTotal / 25))}</span><div className="flex gap-2"><AdminButton disabled={vipPage <= 1} onClick={() => setVipPage((value) => Math.max(1, value - 1))}>Sebelumnya</AdminButton><AdminButton disabled={vipPage * 25 >= vipTotal} onClick={() => setVipPage((value) => value + 1)}>Berikutnya</AdminButton></div></div>
          </section>
        </div>
      )}

      <SidePanel
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title ?? "Detail bukti"}
        subtitle={selected ? `${selected.registration.fullNameSnapshot} · ${selected.registration.user.email}` : undefined}
        wide
        centered
        footer={selected?.status === "SUBMITTED" ? <AdminButton variant="lime" disabled={savingReview || !decision || (decision === "REJECT" && decisionNote.trim().length < 5)} onClick={() => void review()}>{savingReview ? "Mengirim…" : "Submit"}</AdminButton> : undefined}
      >
        {selected && <div className="flex flex-col gap-5">
          <div className="grid gap-2 rounded-2xl bg-canvas p-4 text-sm sm:grid-cols-2">
            <p><span className="text-ink-muted">Event: </span>{selected.registration.competition.name}</p>
            <p><span className="text-ink-muted">Status pendaftaran: </span>{selected.registration.status}</p>
            <p><span className="text-ink-muted">Sekolah: </span>{selected.registration.user.profile?.schoolName ?? selected.registration.schoolNameSnapshot}</p>
            <p><span className="text-ink-muted">Jenjang: </span>{selected.registration.user.profile?.educationLevel?.name ?? "—"}</p>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Gambar bukti ({selected.fileIndexes.length}/{selected.minFiles})</h3>
            {selected.description && <p className="text-sm text-ink-muted">{selected.description}</p>}
            <div className="grid gap-3 sm:grid-cols-2">{selected.fileIndexes.map((index) => <img key={index} src={`/api/evidences/${selected.id}/file?index=${index}`} alt={`Bukti ${selected.title}, file ${index + 1}`} className="max-h-[420px] w-full rounded-2xl border border-line bg-canvas object-contain" />)}</div>
          </div>
          {selected.status === "SUBMITTED" && <label className="flex flex-col gap-1.5 text-sm font-semibold">Catatan / alasan penolakan
            <select value={decision} onChange={(event) => setDecision(event.target.value as "" | "APPROVE" | "REJECT")} className={inputClass}>
              <option value="">Pilih hasil verifikasi</option><option value="APPROVE">Setujui bukti</option><option value="REJECT">Tolak bukti</option>
            </select>
            <textarea value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} rows={3} maxLength={500} className="rounded-2xl border border-line bg-surface p-3 text-sm font-normal text-ink outline-none focus:border-brand-blue" placeholder="Wajib diisi jika menolak bukti" />
          </label>}
          {reviewSuccess && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success">{reviewSuccess}</p>}
          <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
            <h3 className="text-sm font-semibold">Riwayat bukti dan review</h3>
            {selected.history.length === 0 && <p className="text-sm text-ink-muted">Belum ada riwayat.</p>}
            {selected.history.map((item) => <div key={item.id} className="rounded-xl bg-canvas p-3 text-xs">
              <div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{item.action} · {item.status ?? "—"}</span><time className="text-ink-muted">{dateTime(item.createdAt)}</time></div>
              <p className="mt-1 text-ink-muted">{item.actor ? `${item.actor.name} (${item.actor.role})` : "Sistem"} · {item.fileCount} file</p>
              {item.note && <p className="mt-1">{item.note}</p>}
            </div>)}
          </div>
        </div>}
      </SidePanel>
    </>
  );
}

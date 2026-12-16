"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminButton, AdminStat, ConfirmDialog, fmtDate, useToast } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { FilePicker, formatFileSize } from "@/components/ui/file-picker";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";
import { SIZE, drawFrame } from "@/lib/twibbon";

type Requirement = { id: string; title: string; description: string | null; minFiles: number; sortOrder: number; actionUrl: string | null; actionLabel: string | null };
type Competition = {
  id: string;
  name: string;
  status: string;
  freeRegistrationEnabled: boolean;
  vipRegistrationEnabled: boolean;
  vipPrice: number;
  vipIncludedSubjects: number;
  vipExtraSubjectPrice: number;
  maxSubjectsFree: number;
  maxSubjectsVip: number;
  hasTwibbonFrame: boolean;
  guidebook: { size: number | null; uploadedAt: string | null; missing: boolean } | null;
  freeRequirements: Requirement[];
  stats: { free: number; freeActive: number; vip: number; vipActive: number };
};
type ApiError = { error?: { message?: string } | string };

const inputCls = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10";
const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
const errorText = (body: ApiError, fallback: string) => (typeof body.error === "string" ? body.error : body.error?.message) ?? fallback;
const statusLabel: Record<string, string> = { DRAFT: "Draf", PUBLISHED: "Dibuka", REGISTRATION_CLOSED: "Pendaftaran ditutup", ONGOING: "Berlangsung", COMPLETED: "Selesai" };
const slotNote: Record<number, string> = { 1: "Peserta juga mengisi username Instagram.", 2: "Tombol syarat ini membuka pembuat twibbon." };

/** Pratinjau bingkai: PNG khusus event atau bingkai bawaan yang digambar di kanvas. */
function FramePreview({ competitionId, custom, version }: { competitionId: string; custom: boolean; version: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (custom || !ref.current) return;
    const ctx = ref.current.getContext("2d");
    if (ctx) drawFrame(ctx, getComputedStyle(document.body).fontFamily || "sans-serif");
  }, [custom]);
  return (
    <div className="relative aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border border-line bg-[repeating-conic-gradient(#e7e9f2_0_25%,#fff_0_50%)] bg-[length:20px_20px] dark:bg-[repeating-conic-gradient(#2a2e45_0_25%,#1c1f33_0_50%)]">
      {custom
        // eslint-disable-next-line @next/next/no-img-element -- PNG privat dari route terotorisasi.
        ? <img src={`/api/twibbon/frame?eventId=${competitionId}&v=${version}`} alt="Bingkai twibbon event" className="size-full object-contain" />
        : <canvas ref={ref} width={SIZE} height={SIZE} className="size-full" aria-label="Bingkai twibbon bawaan" />}
    </div>
  );
}

export function JalurManager() {
  const toast = useToast();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [frameVersion, setFrameVersion] = useState(0);

  const [reqDraft, setReqDraft] = useState<Requirement[]>([]);
  const [priceDraft, setPriceDraft] = useState({ vipPrice: "", vipExtraSubjectPrice: "" });
  const [frameFile, setFrameFile] = useState<File | undefined>();
  const [pickerKey, setPickerKey] = useState(0);
  const [guideFile, setGuideFile] = useState<File | undefined>();
  const [guidePickerKey, setGuidePickerKey] = useState(0);
  const [guideVersion, setGuideVersion] = useState(0);
  const [confirmGuideRemove, setConfirmGuideRemove] = useState(false);
  const [busy, setBusy] = useState<"" | "req" | "price" | "frame" | "reset" | "guide" | "guide-del">("");

  const active = competitions.find((c) => c.id === activeId);

  const load = useCallback(async (keepId?: string) => {
    try {
      const response = await fetch("/api/admin/jalur", { cache: "no-store" });
      const body = await readJson<{ competitions: Competition[] } & ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Data jalur gagal dimuat."));
      setCompetitions(body.competitions);
      setActiveId((current) => keepId || current || (body.competitions.find((c) => c.status === "PUBLISHED") ?? body.competitions[0])?.id || "");
      setLoadError("");
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Data jalur gagal dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Isi ulang draf setiap ganti event / data baru tersimpan.
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      setReqDraft(active.freeRequirements.map((r) => ({ ...r })));
      setPriceDraft({ vipPrice: String(active.vipPrice), vipExtraSubjectPrice: String(active.vipExtraSubjectPrice) });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active]);

  const patchReq = (id: string, patch: Partial<Requirement>) => setReqDraft((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const reqDirty = Boolean(active) && JSON.stringify(reqDraft) !== JSON.stringify(active?.freeRequirements ?? []);
  const vipPrice = Number(priceDraft.vipPrice);
  const extraPrice = Number(priceDraft.vipExtraSubjectPrice);
  const priceValid = Number.isInteger(vipPrice) && vipPrice >= 0 && Number.isInteger(extraPrice) && extraPrice >= 0 && priceDraft.vipPrice !== "" && priceDraft.vipExtraSubjectPrice !== "";
  const priceDirty = Boolean(active) && (vipPrice !== active?.vipPrice || extraPrice !== active?.vipExtraSubjectPrice);

  async function saveRequirements() {
    if (!active || busy) return;
    setBusy("req");
    try {
      const response = await fetch(`/api/admin/competitions/${active.id}/requirements`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requirements: reqDraft.map((r) => ({ id: r.id, title: r.title.trim(), minFiles: r.minFiles, description: (r.description ?? "").trim(), actionUrl: (r.actionUrl ?? "").trim(), actionLabel: (r.actionLabel ?? "").trim() })) }),
      });
      const body = await readJson<ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Syarat gagal disimpan."));
      toast("Syarat jalur Gratis tersimpan.");
      await load(active.id);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Syarat gagal disimpan.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function savePrice() {
    if (!active || busy || !priceValid) return;
    setBusy("price");
    try {
      const response = await fetch(`/api/admin/jalur/${active.id}/harga`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vipPrice, vipExtraSubjectPrice: extraPrice }),
      });
      const body = await readJson<ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Harga gagal disimpan."));
      toast("Harga tersimpan. Berlaku untuk pendaftaran dan tagihan baru.");
      await load(active.id);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Harga gagal disimpan.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function uploadFrame() {
    if (!active || !frameFile || busy) return;
    setBusy("frame");
    try {
      const form = new FormData();
      form.set("file", frameFile);
      const response = await fetch(`/api/admin/jalur/${active.id}/twibbon`, { method: "POST", body: form });
      const body = await readJson<ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Bingkai gagal diunggah."));
      toast("Bingkai twibbon event diperbarui.");
      setFrameFile(undefined);
      setPickerKey((v) => v + 1);
      setFrameVersion((v) => v + 1);
      await load(active.id);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Bingkai gagal diunggah.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function resetFrame() {
    if (!active || busy) return;
    setBusy("reset");
    try {
      const response = await fetch(`/api/admin/jalur/${active.id}/twibbon`, { method: "DELETE" });
      const body = await readJson<ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Bingkai gagal dihapus."));
      toast("Event ini kembali memakai bingkai bawaan.", "info");
      setFrameVersion((v) => v + 1);
      await load(active.id);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Bingkai gagal dihapus.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function uploadGuidebook() {
    if (!active || !guideFile || busy) return;
    setBusy("guide");
    try {
      const form = new FormData();
      form.set("file", guideFile);
      const response = await fetch(`/api/admin/jalur/${active.id}/buku-panduan`, { method: "POST", body: form });
      const body = await readJson<ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Buku panduan gagal diunggah."));
      toast(active.guidebook ? "Buku panduan event diganti." : "Buku panduan event terpasang.");
      setGuideFile(undefined);
      setGuidePickerKey((v) => v + 1);
      setGuideVersion((v) => v + 1);
      await load(active.id);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Buku panduan gagal diunggah.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function removeGuidebook() {
    if (!active || busy) return;
    setBusy("guide-del");
    try {
      const response = await fetch(`/api/admin/jalur/${active.id}/buku-panduan`, { method: "DELETE" });
      const body = await readJson<ApiError>(response);
      if (!response.ok) throw new Error(errorText(body, "Buku panduan gagal dihapus."));
      toast("Buku panduan dilepas dari event ini.", "info");
      setGuideVersion((v) => v + 1);
      await load(active.id);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Buku panduan gagal dihapus.", "danger");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Jalur Gratis & VIP" subtitle="Atur buku panduan, twibbon dan syarat jalur Gratis, serta harga jalur VIP, untuk tiap event." showBack={false} />

      {loadError && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{loadError}</p>}
      {loading && <p className="text-sm text-ink-muted">Memuat data jalur…</p>}
      {!loading && competitions.length === 0 && !loadError && (
        <p className="rounded-3xl bg-surface p-6 text-sm text-ink-muted">Belum ada event. Buat event dulu di menu <Link href="/admin/event" className="font-semibold text-brand-blue-deep underline">Event</Link>.</p>
      )}

      {competitions.length > 0 && (
        <div role="tablist" aria-label="Pilih event" className="flex flex-wrap gap-2">
          {competitions.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={c.id === activeId}
              onClick={() => { setActiveId(c.id); setGuideFile(undefined); }}
              className={cx("inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition", c.id === activeId ? "bg-brand-navy text-white" : "border border-line bg-surface text-ink hover:bg-canvas")}
            >
              {c.name}
              <span className={cx("text-xs font-medium", c.id === activeId ? "text-white/70" : "text-ink-muted")}>{statusLabel[c.status] ?? c.status}</span>
            </button>
          ))}
        </div>
      )}

      {active && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AdminStat label="Pendaftar Gratis" value={active.stats.free} hint={`${active.stats.freeActive} aktif`} icon="user" tone="green" href="/admin/pendaftaran" />
            <AdminStat label="Pendaftar VIP" value={active.stats.vip} hint={`${active.stats.vipActive} aktif`} icon="star" tone="navy" href="/admin/pendaftaran" />
            <AdminStat label="Harga VIP" value={rupiah(active.vipPrice)} hint={`Termasuk ${active.vipIncludedSubjects} mapel`} icon="qr" tone="blue" />
            <AdminStat label="Mapel tambahan" value={rupiah(active.vipExtraSubjectPrice)} hint="Per mapel, Gratis & VIP" icon="plus" tone="lime" />
          </div>

          {/* ===== Buku panduan ===== */}
          <section aria-labelledby="panduan-title" className="flex flex-col gap-4 rounded-3xl bg-surface p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 id="panduan-title" className="text-lg font-bold">Buku panduan</h2>
                <p className="text-[13px] text-ink-muted">PDF resmi event ini. Peserta wajib membukanya dan menyetujui kebijakan sebelum memilih jalur Gratis atau VIP.</p>
              </div>
              <span className={cx("rounded-full px-3 py-1 text-xs font-bold", active.guidebook && !active.guidebook.missing ? "bg-success-soft text-success" : active.guidebook?.missing ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
                {active.guidebook ? (active.guidebook.missing ? "File hilang" : "Terpasang") : "Belum diunggah"}
              </span>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-2xl bg-canvas p-4">
                {active.guidebook ? (
                  <>
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-brand-blue-soft text-brand-blue-deep"><Icon name="book" size={20} /></span>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="text-sm font-semibold">Buku panduan terpasang</p>
                        <p className="text-xs text-ink-muted">
                          {active.guidebook.missing
                            ? "Kunci file tersimpan, tetapi file tidak ditemukan di penyimpanan. Unggah ulang PDF-nya."
                            : `${active.guidebook.size ? formatFileSize(active.guidebook.size) : "PDF"}${active.guidebook.uploadedAt ? ` · diunggah ${fmtDate(active.guidebook.uploadedAt, true)} WIB` : ""}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!active.guidebook.missing && (
                        <a href={`/api/admin/jalur/${active.id}/buku-panduan?v=${guideVersion}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition hover:bg-canvas">
                          <Icon name="eye" size={18} />Lihat
                        </a>
                      )}
                      <AdminButton variant="ghost" icon="trash" disabled={busy !== ""} onClick={() => setConfirmGuideRemove(true)}>{busy === "guide-del" ? "Menghapus…" : "Hapus"}</AdminButton>
                    </div>
                  </>
                ) : (
                  <p className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-muted">
                    <Icon name="info" size={16} className="mt-0.5 flex-none" />
                    Belum ada buku panduan. Peserta akan melihat pesan &ldquo;Buku panduan belum diunggah panitia&rdquo; dan belum bisa menyetujui kebijakan untuk mendaftar.
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-3">
                <FilePicker key={`${active.id}:${guidePickerKey}`} label={active.guidebook ? "Ganti dengan PDF baru" : "Unggah buku panduan (PDF)"} hint="PDF, maks. 20 MB. File lama otomatis diganti." accept="application/pdf" file={guideFile} onChange={setGuideFile} buttonLabel="Pilih PDF" disabled={busy !== ""} />
                <div className="flex flex-wrap justify-end gap-2">
                  <AdminButton variant="primary" icon="book" disabled={!guideFile || busy !== ""} onClick={() => void uploadGuidebook()}>{busy === "guide" ? "Mengunggah…" : active.guidebook ? "Ganti buku panduan" : "Pasang buku panduan"}</AdminButton>
                </div>
              </div>
            </div>
          </section>
          <ConfirmDialog
            open={confirmGuideRemove}
            onClose={() => setConfirmGuideRemove(false)}
            title="Hapus buku panduan?"
            text={`Buku panduan ${active.name} akan dilepas dan filenya dihapus. Peserta tidak bisa membaca panduan dan menyetujui kebijakan sampai PDF baru diunggah.`}
            confirmLabel="Ya, hapus"
            danger
            onConfirm={() => void removeGuidebook()}
          />

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            {/* ===== Jalur Gratis ===== */}
            <section aria-labelledby="gratis-title" className="flex flex-col gap-5 rounded-3xl bg-surface p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 id="gratis-title" className="text-lg font-bold">Jalur Gratis</h2>
                  <p className="text-[13px] text-ink-muted">5 mapel gratis setelah peserta mengirim bukti semua syarat di bawah.</p>
                </div>
                <span className={cx("rounded-full px-3 py-1 text-xs font-bold", active.freeRegistrationEnabled ? "bg-success-soft text-success" : "bg-canvas text-ink-muted")}>{active.freeRegistrationEnabled ? "Dibuka" : "Ditutup"}</span>
              </div>

              <div className="flex flex-col gap-4 rounded-2xl bg-canvas p-4 sm:flex-row sm:items-start">
                <FramePreview key={`${active.id}:${active.hasTwibbonFrame}:${frameVersion}`} competitionId={active.id} custom={active.hasTwibbonFrame} version={frameVersion} />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-[15px] font-bold">Twibbon event</h3>
                    <p className="text-[13px] leading-relaxed text-ink-muted">
                      {active.hasTwibbonFrame ? "Event ini memakai bingkai khusus. " : "Event ini memakai bingkai bawaan Aksara Champion. "}
                      Unggah PNG persegi 1080×1080 dengan area foto transparan; foto peserta tampil di bawah bingkai.
                    </p>
                  </div>
                  <FilePicker key={pickerKey} label="Bingkai baru (PNG)" hint="PNG persegi, maks. 5 MB." accept="image/png" file={frameFile} onChange={setFrameFile} buttonLabel="Pilih PNG" disabled={busy !== ""} />
                  <div className="flex flex-wrap gap-2">
                    <AdminButton variant="primary" icon="image" disabled={!frameFile || busy !== ""} onClick={() => void uploadFrame()}>{busy === "frame" ? "Mengunggah…" : "Pakai bingkai ini"}</AdminButton>
                    {active.hasTwibbonFrame && <AdminButton variant="ghost" disabled={busy !== ""} onClick={() => void resetFrame()}>{busy === "reset" ? "Menghapus…" : "Kembalikan ke bawaan"}</AdminButton>}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <h3 className="text-[15px] font-bold">Syarat pendaftaran</h3>
                  <span className="text-xs text-ink-muted">Perubahan langsung terlihat oleh peserta baru.</span>
                </div>
                {reqDraft.length === 0 && <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">Event ini belum punya 5 syarat Gratis.</p>}
                {reqDraft.map((r) => (
                  <div key={r.id} className="flex flex-col gap-3 rounded-2xl border border-line-soft p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid size-8 flex-none place-items-center rounded-full bg-brand-blue-soft text-sm font-bold text-brand-blue-deep">{r.sortOrder}</span>
                      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_120px]">
                        <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Judul syarat
                          <input className={inputCls} value={r.title} maxLength={120} onChange={(e) => patchReq(r.id, { title: e.target.value })} />
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Jumlah bukti
                          <select className={inputCls} value={r.minFiles} onChange={(e) => patchReq(r.id, { minFiles: Number(e.target.value) })}>
                            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} gambar</option>)}
                          </select>
                        </label>
                      </div>
                    </div>
                    <div className="flex flex-col gap-3 sm:pl-11">
                      <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Petunjuk untuk peserta
                        <textarea rows={2} className={`${inputCls} h-auto py-2.5 leading-relaxed`} value={r.description ?? ""} maxLength={1000} onChange={(e) => patchReq(r.id, { description: e.target.value })} />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                        <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Tautan (opsional, https)
                          <input className={inputCls} value={r.actionUrl ?? ""} placeholder={r.sortOrder === 2 ? "Kosongkan untuk pembuat twibbon bawaan" : "https://instagram.com/…"} onChange={(e) => patchReq(r.id, { actionUrl: e.target.value })} />
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Teks tombol
                          <input className={inputCls} value={r.actionLabel ?? ""} maxLength={100} placeholder="Buka tautan resmi" onChange={(e) => patchReq(r.id, { actionLabel: e.target.value })} />
                        </label>
                      </div>
                      {slotNote[r.sortOrder] && <p className="flex items-center gap-1.5 text-xs text-ink-muted"><Icon name="info" size={14} />{slotNote[r.sortOrder]}</p>}
                    </div>
                  </div>
                ))}
                {reqDraft.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {reqDirty && <AdminButton variant="ghost" disabled={busy !== ""} onClick={() => active && setReqDraft(active.freeRequirements.map((r) => ({ ...r })))}>Batalkan</AdminButton>}
                    <AdminButton variant="primary" disabled={!reqDirty || busy !== "" || reqDraft.some((r) => r.title.trim().length < 3 || (r.description ?? "").trim().length < 5)} onClick={() => void saveRequirements()}>{busy === "req" ? "Menyimpan…" : "Simpan syarat"}</AdminButton>
                  </div>
                )}
              </div>
            </section>

            {/* ===== Jalur VIP ===== */}
            <section aria-labelledby="vip-title" className="flex flex-col gap-5 rounded-3xl bg-surface p-5 shadow-sm sm:p-6 xl:sticky xl:top-24">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 id="vip-title" className="text-lg font-bold">Jalur VIP</h2>
                  <p className="text-[13px] text-ink-muted">Tanpa syarat, aktif setelah pembayaran QRIS diverifikasi.</p>
                </div>
                <span className={cx("rounded-full px-3 py-1 text-xs font-bold", active.vipRegistrationEnabled ? "bg-success-soft text-success" : "bg-canvas text-ink-muted")}>{active.vipRegistrationEnabled ? "Dibuka" : "Ditutup"}</span>
              </div>
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Harga VIP (termasuk {active.vipIncludedSubjects} mapel)
                <span className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-muted">Rp</span>
                  <input className={`${inputCls} pl-9 tabular`} inputMode="numeric" value={priceDraft.vipPrice} onChange={(e) => setPriceDraft((d) => ({ ...d, vipPrice: e.target.value.replace(/\D/g, "") }))} />
                </span>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-muted">Harga tiap mapel tambahan
                <span className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-muted">Rp</span>
                  <input className={`${inputCls} pl-9 tabular`} inputMode="numeric" value={priceDraft.vipExtraSubjectPrice} onChange={(e) => setPriceDraft((d) => ({ ...d, vipExtraSubjectPrice: e.target.value.replace(/\D/g, "") }))} />
                </span>
                <span className="font-normal">Dipakai untuk mapel ke-6 dst. di jalur VIP maupun Gratis.</span>
              </label>
              {priceValid && (
                <div className="flex flex-col gap-1.5 rounded-2xl bg-canvas p-4 text-sm">
                  <span className="text-xs font-semibold text-ink-muted">Contoh tagihan</span>
                  <span className="flex justify-between"><span>VIP {active.vipIncludedSubjects} mapel</span><b className="tabular">{rupiah(vipPrice)}</b></span>
                  <span className="flex justify-between"><span>VIP {active.vipIncludedSubjects + 2} mapel</span><b className="tabular">{rupiah(vipPrice + 2 * extraPrice)}</b></span>
                  <span className="flex justify-between"><span>Gratis 7 mapel</span><b className="tabular">{rupiah(2 * extraPrice)}</b></span>
                </div>
              )}
              <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-muted"><Icon name="info" size={14} className="mt-0.5 flex-none" />Harga baru berlaku untuk pendaftaran dan tagihan baru. Peserta yang sudah membayar atau sudah punya tagihan tetap dengan nominal lamanya.</p>
              <div className="flex flex-wrap justify-end gap-2">
                {priceDirty && <AdminButton variant="ghost" disabled={busy !== ""} onClick={() => setPriceDraft({ vipPrice: String(active.vipPrice), vipExtraSubjectPrice: String(active.vipExtraSubjectPrice) })}>Batalkan</AdminButton>}
                <AdminButton variant="primary" disabled={!priceDirty || !priceValid || busy !== ""} onClick={() => void savePrice()}>{busy === "price" ? "Menyimpan…" : "Simpan harga"}</AdminButton>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

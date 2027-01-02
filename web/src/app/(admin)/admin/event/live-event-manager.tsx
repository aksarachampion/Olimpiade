"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";
import { AdminButton, AdminStat, ConfirmDialog, Field, Segmented, SelectInput, SidePanel, StatusPill, TextArea, TextInput, rupiah, useToast } from "@/components/admin/kit";
import { isHttpGroupLink } from "@/lib/competition-policies";

/* ------------------------------------------------------------------ */
/* Tipe data dari /api/admin/competitions                              */
/* ------------------------------------------------------------------ */

type Requirement = { id: string; title: string; description: string | null; actionUrl: string | null; actionLabel: string | null; minFiles: number; sortOrder: number };
type CatalogSubject = { id: string; code: string; name: string; description: string | null; educationLevel: { code: string; name: string } };
type EventSubject = { id: string; windowStartAt: string; windowEndAt: string; durationMinutes: number; questionCount: number; subject: { id: string; code: string; name: string; educationLevel: { name: string; code: string } } };
type Competition = {
  id: string; name: string; slug: string; description: string | null; status: string;
  registrationOpenAt: string | null; registrationCloseAt: string | null; eventStartAt: string | null; eventEndAt: string | null;
  groupLink: string | null;
  eventType: "REGULER" | "TRY_OUT"; scoringMethod: "WEIGHTED" | "IRT_2PL"; tryoutPackageId: string | null;
  vipPrice: string | number; vipIncludedSubjects: number; vipExtraSubjectPrice: string | number;
  maxSubjectsFree: number; maxSubjectsVip: number; freeRegistrationEnabled: boolean; vipRegistrationEnabled: boolean;
  _count: { registrations: number };
  subjects: EventSubject[];
  freeRequirements: Requirement[];
};
type EventDraft = { eventType: "REGULER" | "TRY_OUT"; scoringMethod: "WEIGHTED" | "IRT_2PL"; tryoutPackageId: string; name: string; description: string; groupLink: string; registrationOpenAt: string; registrationCloseAt: string; eventStartAt: string; eventEndAt: string; vipPrice: string; maxSubjectsFree: number; maxSubjectsVip: number };
type Tab = "info" | "mapel" | "syarat";

const LEVELS = [
  { code: "SD", label: "SD/MI" },
  { code: "SMP", label: "SMP/MTs" },
  { code: "SMA", label: "SMA/MA/SMK" },
  { code: "UNIVERSITAS", label: "Universitas" },
] as const;

/* ------------------------------------------------------------------ */
/* Waktu: semua input admin dianggap WIB (UTC+7), apa pun zona browser */
/* ------------------------------------------------------------------ */

const WIB_MS = 7 * 3600_000;
/** Event yang selesai lebih dari ±3 bulan lalu otomatis masuk bagian Arsip di daftar admin. */
const ARCHIVE_AFTER_MS = 90 * 24 * 3600_000;
/** ISO → nilai input datetime-local dalam WIB ("YYYY-MM-DDTHH:mm"). */
const toWibInput = (iso: string | null) => iso ? new Date(new Date(iso).getTime() + WIB_MS).toISOString().slice(0, 16) : "";
/** Nilai datetime-local (WIB) → ISO UTC. */
const fromWibInput = (value: string) => new Date(`${value}:00+07:00`).toISOString();
const wibParts = (iso: string) => { const d = toWibInput(iso); return { date: d.slice(0, 10), time: d.slice(11, 16) }; };
const fmtWib = (iso: string | null, withTime = true) => iso ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}), timeZone: "Asia/Jakarta" }).format(new Date(iso)) + (withTime ? " WIB" : "") : "Belum diisi";
const minutesBetween = (start: string, end: string) => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  return eh * 60 + em - (sh * 60 + sm);
};

const emptyDraft = (): EventDraft => ({ eventType: "REGULER", scoringMethod: "WEIGHTED", tryoutPackageId: "", name: "", description: "", groupLink: "", registrationOpenAt: "", registrationCloseAt: "", eventStartAt: "", eventEndAt: "", vipPrice: "30000", maxSubjectsFree: 10, maxSubjectsVip: 10 });
const toDraft = (row: Competition): EventDraft => ({
  eventType: row.eventType, scoringMethod: row.scoringMethod, tryoutPackageId: row.tryoutPackageId ?? "",
  name: row.name, description: row.description ?? "", groupLink: row.groupLink ?? "",
  registrationOpenAt: toWibInput(row.registrationOpenAt), registrationCloseAt: toWibInput(row.registrationCloseAt),
  eventStartAt: toWibInput(row.eventStartAt), eventEndAt: toWibInput(row.eventEndAt),
  vipPrice: String(row.vipPrice), maxSubjectsFree: row.maxSubjectsFree, maxSubjectsVip: row.maxSubjectsVip,
});
const draftPayload = (d: EventDraft) => ({
  ...d,
  tryoutPackageId: d.eventType === "TRY_OUT" && d.tryoutPackageId ? d.tryoutPackageId : null,
  registrationOpenAt: fromWibInput(d.registrationOpenAt), registrationCloseAt: fromWibInput(d.registrationCloseAt),
  eventStartAt: fromWibInput(d.eventStartAt), eventEndAt: fromWibInput(d.eventEndAt),
  maxSubjectsFree: Number(d.maxSubjectsFree), maxSubjectsVip: Number(d.maxSubjectsVip),
});
const draftError = (d: EventDraft) => {
  if (d.name.trim().length < 3) return "Nama event minimal 3 karakter.";
  if (!d.registrationOpenAt || !d.registrationCloseAt || !d.eventStartAt || !d.eventEndAt) return "Lengkapi keempat tanggal.";
  if (d.registrationCloseAt <= d.registrationOpenAt) return "Pendaftaran ditutup harus setelah pendaftaran dibuka.";
  if (d.eventEndAt < d.eventStartAt) return "Event berakhir tidak boleh sebelum event dimulai.";
  if (Number(d.maxSubjectsFree) < 5 || Number(d.maxSubjectsFree) > 20) return "Batas total mapel jalur Gratis harus 5–20.";
  if (d.groupLink.trim() && !isHttpGroupLink(d.groupLink.trim())) return "Tautan grup harus URL HTTP atau HTTPS yang valid.";
  return "";
};

/* ------------------------------------------------------------------ */
/* Bagaimana event terlihat oleh peserta                               */
/* ------------------------------------------------------------------ */

type Visibility = { tone: "green" | "amber" | "gray" | "blue"; icon: IconName; label: string; detail: string };
function visibilityOf(row: Competition, now: number): Visibility {
  const open = row.registrationOpenAt ? new Date(row.registrationOpenAt).getTime() : null;
  const close = row.registrationCloseAt ? new Date(row.registrationCloseAt).getTime() : null;
  if (row.status === "DRAFT") return { tone: "gray", icon: "eyeOff", label: "Belum terlihat peserta", detail: "Masih draf. Lengkapi checklist lalu terbitkan." };
  if (row.status === "ARCHIVED") return { tone: "gray", icon: "eyeOff", label: "Diarsipkan", detail: "Tidak tampil di mana pun." };
  if (row.status === "PUBLISHED" && open && close) {
    if (now < open) return { tone: "blue", icon: "clock", label: "Segera dibuka", detail: `Peserta melihat event ini, pendaftaran dibuka ${fmtWib(row.registrationOpenAt)}.` };
    if (now < close) return { tone: "green", icon: "eye", label: "Tampil & bisa didaftar", detail: `Pendaftaran ditutup ${fmtWib(row.registrationCloseAt)}.` };
    return { tone: "amber", icon: "warning", label: "Masa pendaftaran lewat", detail: "Event terbit, tetapi tanggal tutup pendaftaran sudah lewat. Perpanjang tanggalnya bila perlu." };
  }
  if (row.status === "REGISTRATION_CLOSED") return { tone: "amber", icon: "lock", label: "Pendaftaran ditutup", detail: "Peserta terdaftar tetap bisa ujian; pendaftar baru tidak bisa masuk." };
  return { tone: "blue", icon: "eye", label: "Berjalan", detail: "" };
}
const toneCls = { green: "bg-success-soft text-success", amber: "bg-warning-soft text-warning", gray: "bg-canvas text-ink-muted", blue: "bg-brand-blue-soft text-brand-blue-deep" } as const;

/* ------------------------------------------------------------------ */

async function request<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { method, cache: "no-store", ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result?.error?.message ?? "Permintaan gagal. Coba lagi.");
  return result as T;
}

export function LiveEventManager({ canDelete }: { canDelete: boolean }) {
  const toast = useToast();
  const [rows, setRows] = useState<Competition[]>([]);
  const [catalog, setCatalog] = useState<CatalogSubject[]>([]);
  const [packages, setPackages] = useState<{ id: string; name: string; subtests: string[][] }[]>([]);
  useEffect(() => {
    const t = window.setTimeout(() => void request<{ packages: { id: string; name: string; subtests: string[][] }[] }>("/api/admin/irt", "GET").then((r) => setPackages(r.packages)).catch(() => setPackages([])), 0);
    return () => window.clearTimeout(t);
  }, []);
  // 4 jenjang dasar + jenjang tambahan yang punya mapel di katalog (dibuat admin di menu Jenjang).
  const levels = useMemo(() => {
    const extra = new Map<string, string>();
    for (const c of catalog) if (!LEVELS.some((l) => l.code === c.educationLevel.code)) extra.set(c.educationLevel.code, c.educationLevel.name);
    return [...LEVELS.map((l) => ({ code: l.code as string, label: l.label as string })), ...[...extra].map(([code, label]) => ({ code, label }))];
  }, [catalog]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("info");
  const [createOpen, setCreateOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState<EventDraft>(emptyDraft());
  const [editDraft, setEditDraft] = useState<EventDraft | null>(null);
  const [reqDraft, setReqDraft] = useState<Requirement[]>([]);
  const [subjectPanel, setSubjectPanel] = useState<null | { editingId: string; levelCode: string; catalogId: string; date: string; start: string; end: string; questionCount: number; alsoLevels: string[] }>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [confirm, setConfirm] = useState<null | { title: string; text: string; label: string; danger?: boolean; run: () => Promise<void> }>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);

  const load = useCallback(async (focusId?: string) => {
    try {
      const [events, subjects] = await Promise.all([
        request<{ competitions: Competition[] }>("/api/admin/competitions", "GET"),
        request<{ subjects: CatalogSubject[] }>("/api/admin/subjects", "GET"),
      ]);
      setRows(events.competitions);
      setCatalog(subjects.subjects);
      setSelected((current) => {
        const want = focusId ?? current;
        const next = events.competitions.some((r) => r.id === want) ? want : events.competitions[0]?.id ?? "";
        const row = events.competitions.find((r) => r.id === next);
        setEditDraft(row ? toDraft(row) : null);
        setReqDraft(row ? row.freeRequirements : []);
        return next;
      });
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Daftar event gagal dimuat."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);

  const active = rows.find((r) => r.id === selected) ?? null;
  const selectEvent = (row: Competition) => { setSelected(row.id); setEditDraft(toDraft(row)); setReqDraft(row.freeRequirements); };

  /** Jalankan aksi API, tampilkan toast, lalu muat ulang data. */
  const run = async (action: () => Promise<unknown>, message: string, focusId?: string) => {
    setBusy(true);
    try { await action(); toast(message); await load(focusId); return true; }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Perubahan gagal disimpan.", "danger"); return false; }
    finally { setBusy(false); }
  };

  /* ---------- statistik ---------- */
  const stats = useMemo(() => ({
    total: rows.length,
    live: rows.filter((r) => visibilityOf(r, now).tone === "green").length,
    draft: rows.filter((r) => r.status === "DRAFT").length,
    registrants: rows.reduce((s, r) => s + r._count.registrations, 0),
  }), [rows, now]);

  /* ---------- checklist terbit ---------- */
  const checklist = active ? [
    { ok: !!(active.registrationOpenAt && active.registrationCloseAt && active.eventStartAt && active.eventEndAt), label: "Jadwal pendaftaran & event diisi", go: "info" as Tab },
    { ok: active.subjects.length > 0, label: `Minimal 1 mapel dijadwalkan (${active.subjects.length} mapel)`, go: "mapel" as Tab },
    { ok: active.freeRequirements.length === 5, label: `5 persyaratan jalur Gratis (${active.freeRequirements.length}/5)`, go: "syarat" as Tab },
  ] : [];
  const ready = checklist.every((c) => c.ok);

  /* ---------- aksi ---------- */
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = draftError(createDraft);
    if (problem) { toast(problem, "danger"); return; }
    setBusy(true);
    try {
      const result = await request<{ competition: Competition }>("/api/admin/competitions", "POST", {
        ...draftPayload(createDraft), vipIncludedSubjects: 5, vipExtraSubjectPrice: "10000",
        freeRegistrationEnabled: true, vipRegistrationEnabled: true, freeRegistrationMode: "REVIEW", paymentExpiryMinutes: 60,
      });
      // Try Out: jadwal tujuh subtes dibuat otomatis dari paket, jadi tidak perlu tab Mapel.
      toast("Event draf dibuat. Lanjutkan dengan menambahkan mapel.");
      setCreateOpen(false); setCreateDraft(emptyDraft()); setTab("mapel");
      await load(result.competition.id);
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Event gagal dibuat.", "danger"); }
    finally { setBusy(false); }
  };

  const saveInfo = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !editDraft) return;
    const problem = draftError(editDraft);
    if (problem) { toast(problem, "danger"); return; }
    await run(() => request(`/api/admin/competitions/${active.id}`, "PUT", draftPayload(editDraft)), "Informasi event tersimpan.");
  };

  const setStatus = (status: string, message: string) => active && run(() => request(`/api/admin/competitions/${active.id}/status`, "POST", { status }), message);

  const saveRequirements = async () => {
    if (!active) return;
    await run(() => request(`/api/admin/competitions/${active.id}/requirements`, "PUT", {
      requirements: reqDraft.map(({ id, description, actionUrl, actionLabel }) => ({ id, description: description ?? "", actionUrl: actionUrl ?? "", actionLabel: actionLabel ?? "" })),
    }), "Persyaratan Gratis tersimpan.");
  };

  const openSubjectPanel = (item?: EventSubject) => {
    if (item) {
      const s = wibParts(item.windowStartAt); const e = wibParts(item.windowEndAt);
      setSubjectPanel({ editingId: item.id, levelCode: item.subject.educationLevel.code, catalogId: item.subject.id, date: s.date, start: s.time, end: e.time, questionCount: item.questionCount, alsoLevels: [] });
    } else {
      const lastDate = active?.eventStartAt ? wibParts(active.eventStartAt).date : "";
      setSubjectPanel({ editingId: "", levelCode: "SMA", catalogId: "", date: lastDate, start: "08:00", end: "10:00", questionCount: 30, alsoLevels: [] });
    }
  };

  const saveSubject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !subjectPanel) return;
    const item = catalog.find((c) => c.id === subjectPanel.catalogId);
    if (!item) { toast("Pilih mata pelajaran.", "danger"); return; }
    const minutes = minutesBetween(subjectPanel.start, subjectPanel.end);
    if (minutes < 20) { toast("Waktu selesai minimal 20 menit setelah waktu mulai.", "danger"); return; }
    const start = new Date(`${subjectPanel.date}T${subjectPanel.start}:00+07:00`);
    const end = new Date(`${subjectPanel.date}T${subjectPanel.end}:00+07:00`);
    // Peserta boleh mulai kapan saja selama jendela masih berjalan (batas mulai = 1 menit sebelum selesai).
    // Yang masuk terlambat mengerjakan sampai waktu selesai jendela.
    const times = {
      questionCount: subjectPanel.questionCount,
      windowStartAt: start.toISOString(),
      startCloseAt: new Date(end.getTime() - 60_000).toISOString(),
      windowEndAt: end.toISOString(),
    };
    // Mapel yang sama untuk jenjang lain (mis. Bahasa Indonesia SD/SMP/SMA/PT) di jam yang sama.
    const targets = [{ levelCode: subjectPanel.levelCode, item }, ...subjectPanel.alsoLevels.flatMap((code) => {
      const other = catalog.find((c) => c.educationLevel.code === code && c.name === item.name);
      return other ? [{ levelCode: code, item: other }] : [];
    })];
    const levelLabel = (code: string) => levels.find((l) => l.code === code)?.label ?? code;
    const ok = await run(async () => {
      const failed: string[] = [];
      for (const t of targets) {
        try { await request(`/api/admin/competitions/${active.id}/subjects`, "POST", { levelCode: t.levelCode, subjectId: t.item.id, ...times }); }
        catch (cause) { failed.push(`${levelLabel(t.levelCode)}: ${cause instanceof Error ? cause.message : "gagal"}`); }
      }
      if (failed.length === targets.length) throw new Error(failed.join(" "));
      if (failed.length) toast(`Sebagian gagal. ${failed.join(" ")}`, "warning");
    }, subjectPanel.editingId ? "Jadwal mapel diperbarui." : targets.length > 1 ? `${item.name} dijadwalkan untuk ${targets.length} jenjang.` : `${item.name} ditambahkan.`);
    if (ok) setSubjectPanel(null);
  };

  const removeEvent = (row: Competition) => setConfirm({
    title: "Hapus Event?", text: `${row.name}. Apakah Anda yakin ingin menghapus event ini? Tindakan ini dapat memengaruhi data yang terkait dengan event dan tidak dapat dibatalkan.`, label: "Ya, Hapus Event", danger: true,
    run: async () => { await run(() => request(`/api/admin/competitions/${row.id}`, "DELETE"), "Event dihapus."); },
  });
  const archiveEvent = (row: Competition) => setConfirm({
    title: "Arsipkan event?", text: `${row.name} disembunyikan dari peserta dan dipindah ke bagian Arsip. Data pendaftaran, pembayaran, dan sertifikat tetap tersimpan. Bisa dipulihkan kapan saja.`, label: "Arsipkan", danger: true,
    run: async () => { await setStatus("ARCHIVED", "Event diarsipkan."); },
  });

  const removeSubject = (item: EventSubject) => setConfirm({
    title: `Hapus ${item.subject.name}?`, text: `Jadwal ${item.subject.name} (${item.subject.educationLevel.name}) dihapus dari event ini.`, label: "Hapus mapel", danger: true,
    run: async () => { if (active) await run(() => request(`/api/admin/competitions/${active.id}/subjects/${item.id}`, "DELETE"), "Mapel dihapus."); },
  });

  /* ---------- render ---------- */
  const vis = active ? visibilityOf(active, now) : null;
  const editable = active?.status === "DRAFT";
  const isOld = (r: Competition) => !!r.eventEndAt && now - new Date(r.eventEndAt).getTime() > ARCHIVE_AFTER_MS;
  const archivedRows = rows.filter((r) => r.status === "ARCHIVED" || isOld(r));
  const activeRows = rows.filter((r) => !archivedRows.includes(r));
  const subjectsByLevel = levels.map((l) => ({ ...l, items: (active?.subjects ?? []).filter((s) => s.subject.educationLevel.code === l.code) }));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Kelola Event" subtitle="Buat event, jadwalkan mapel per jenjang, lalu terbitkan agar muncul di halaman Pilih Event peserta." showBack={false}>
        <AdminButton variant="lime" icon="plus" onClick={() => setCreateOpen(true)}>Buat event baru</AdminButton>
      </PageHeader>

      {error && <p role="alert" className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminStat label="Total event" value={stats.total} icon="calendar" />
        <AdminStat label="Bisa didaftar peserta" value={stats.live} icon="eye" tone="green" />
        <AdminStat label="Masih draf" value={stats.draft} icon="edit" tone="amber" />
        <AdminStat label="Total pendaftaran" value={stats.registrants} icon="user" tone="navy" />
      </div>

      {loading ? (
        <div className="rounded-[28px] bg-surface p-10 text-center text-sm text-ink-muted">Memuat event…</div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[28px] bg-surface p-10 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue-deep"><Icon name="calendar" size={26} /></span>
          <h2 className="text-lg font-semibold">Belum ada event</h2>
          <p className="max-w-md text-sm text-ink-muted">Mulai dengan membuat event. Event dibuat sebagai draf, lalu kamu tambahkan mapel dan terbitkan.</p>
          <AdminButton variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>Buat event pertama</AdminButton>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[320px_1fr]">
          {/* Daftar event */}
          <aside className="flex flex-col gap-2 rounded-[28px] bg-surface p-3 xl:sticky xl:top-24">
            <div className="flex items-center justify-between px-2 pt-1 pb-2">
              <span className="text-sm font-semibold">Semua event</span>
              <button type="button" onClick={() => void load()} className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-canvas" aria-label="Muat ulang"><Icon name="refresh" size={16} /></button>
            </div>
            {activeRows.length === 0 && <p className="px-2 py-3 text-sm text-ink-muted">Tidak ada event aktif.</p>}
            {[...activeRows, ...(showArchive ? archivedRows : [])].map((row, index) => {
              const v = visibilityOf(row, now);
              const divider = showArchive && index === activeRows.length;
              const on = row.id === selected;
              return (
                <div key={row.id} className="flex flex-col gap-2">
                {divider && <span className="px-2 pt-3 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">Arsip & event lama</span>}
                <button type="button" onClick={() => selectEvent(row)} className={cx("flex flex-col gap-2 rounded-2xl border p-3.5 text-left transition", on ? "border-brand-blue bg-brand-blue-soft/60" : "border-transparent hover:bg-canvas")}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold leading-snug">{row.name}</span>
                    <StatusPill status={row.status} />
                  </span>
                  <span className={cx("inline-flex items-center gap-1.5 self-start rounded-full px-2 py-0.5 text-[11px] font-semibold", toneCls[v.tone])}><Icon name={v.icon} size={12} />{v.label}</span>
                  <span className="text-xs text-ink-muted">{row.subjects.length} mapel · {row._count.registrations} pendaftar · {fmtWib(row.eventStartAt, false)}</span>
                </button>
                </div>
              );
            })}
            {archivedRows.length > 0 && (
              <button type="button" onClick={() => setShowArchive((v) => !v)} className="mt-1 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-line p-3 text-[13px] font-medium text-ink-muted hover:bg-canvas">
                <Icon name={showArchive ? "eyeOff" : "eye"} size={14} />{showArchive ? "Sembunyikan arsip" : `Lihat arsip & event lama (${archivedRows.length})`}
              </button>
            )}
          </aside>

          {/* Detail event */}
          {active && editDraft && vis && (
            <section className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-semibold tracking-tight">{active.name}</h2><StatusPill status={active.status} /></div>
                    <p className="text-sm text-ink-muted">Pendaftaran {fmtWib(active.registrationOpenAt)} – {fmtWib(active.registrationCloseAt)} · Ujian {fmtWib(active.eventStartAt, false)} – {fmtWib(active.eventEndAt, false)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canDelete && <AdminButton variant="danger" icon="trash" disabled={busy} onClick={() => removeEvent(active)}>Hapus Event</AdminButton>}
                    {active.status === "DRAFT" && <>
                      <AdminButton variant="ghost" icon="eyeOff" disabled={busy} onClick={() => archiveEvent(active)}>Arsipkan</AdminButton>
                      <AdminButton variant="lime" icon="send" disabled={busy || !ready} onClick={() => setConfirm({ title: "Terbitkan event?", text: `${active.name} akan muncul di halaman Pilih Event peserta. Mapel tidak bisa diubah setelah terbit (kembalikan ke draf dulu bila perlu).`, label: "Terbitkan", run: async () => { await setStatus("PUBLISHED", "Event terbit dan terlihat oleh peserta."); } })}>Terbitkan</AdminButton>
                    </>}
                    {active.status === "PUBLISHED" && <>
                      <AdminButton disabled={busy} icon="edit" onClick={() => setConfirm({ title: "Kembalikan ke draf?", text: "Event disembunyikan dari peserta sampai diterbitkan lagi. Pakai ini untuk mengubah mapel.", label: "Jadikan draf", run: async () => { await setStatus("DRAFT", "Event dikembalikan menjadi draf."); } })}>Jadikan draf</AdminButton>
                      <AdminButton variant="primary" icon="lock" disabled={busy} onClick={() => setConfirm({ title: "Tutup pendaftaran?", text: "Pendaftar baru tidak bisa masuk. Peserta yang sudah terdaftar tetap bisa ujian.", label: "Tutup pendaftaran", run: async () => { await setStatus("REGISTRATION_CLOSED", "Pendaftaran ditutup."); } })}>Tutup pendaftaran</AdminButton>
                    </>}
                    {active.status === "REGISTRATION_CLOSED" && <>
                      <AdminButton variant="ghost" icon="eyeOff" disabled={busy} onClick={() => archiveEvent(active)}>Arsipkan</AdminButton>
                      <AdminButton variant="primary" icon="refresh" disabled={busy} onClick={() => void setStatus("PUBLISHED", "Pendaftaran dibuka kembali.")}>Buka lagi pendaftaran</AdminButton>
                    </>}
                    {active.status === "COMPLETED" && <>
                      <AdminButton variant="ghost" icon="eyeOff" disabled={busy} onClick={() => archiveEvent(active)}>Arsipkan</AdminButton>
                    </>}
                    {active.status === "ARCHIVED" && <>
                      <AdminButton variant="primary" icon="refresh" disabled={busy} onClick={() => void setStatus("DRAFT", "Event dipulihkan sebagai draf.")}>Pulihkan jadi draf</AdminButton>
                    </>}
                  </div>
                </div>

                <div className={cx("flex items-start gap-3 rounded-2xl p-4", toneCls[vis.tone])}>
                  <Icon name={vis.icon} size={20} className="mt-0.5 flex-none" />
                  <div className="flex flex-col gap-0.5"><span className="text-sm font-semibold">{vis.label}</span>{vis.detail && <span className="text-[13px] opacity-90">{vis.detail}</span>}</div>
                </div>

                {isOld(active) && active.status !== "ARCHIVED" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 p-4 text-[13px]">
                    <span><b>Event ini selesai lebih dari 3 bulan lalu.</b> Sudah dipindah ke bagian Arsip di daftar. Arsipkan agar status rapi{active._count.registrations === 0 ? ", atau hapus permanen karena belum ada pendaftar" : ""}.</span>
                    {active.status === "REGISTRATION_CLOSED" || active.status === "COMPLETED" || active.status === "DRAFT" ? <AdminButton variant="ghost" icon="eyeOff" disabled={busy} onClick={() => archiveEvent(active)}>Arsipkan sekarang</AdminButton> : <span className="text-ink-muted">Tutup pendaftaran dulu untuk mengarsipkan.</span>}
                  </div>
                )}
                {active.status === "DRAFT" && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {checklist.map((c) => (
                      <button key={c.label} type="button" onClick={() => setTab(c.go)} className={cx("flex items-center gap-2.5 rounded-2xl border p-3 text-left text-[13px] font-medium transition hover:bg-canvas", c.ok ? "border-success/30" : "border-warning/40")}>
                        <span className={cx("flex size-7 flex-none items-center justify-center rounded-full", c.ok ? "bg-success text-white" : "bg-warning-soft text-warning")}><Icon name={c.ok ? "check" : "warning"} size={14} /></span>
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Segmented id="event-tab" label="Bagian event" value={tab} onChange={setTab} options={[
                { value: "info", label: "Info & jadwal" },
                { value: "mapel", label: "Mapel", count: active.subjects.length },
                { value: "syarat", label: "Persyaratan Gratis", count: active.freeRequirements.length },
              ]} />

              {tab === "info" && (
                <form onSubmit={(e) => void saveInfo(e)} className="flex flex-col gap-5 rounded-[28px] bg-surface p-5 sm:p-6">
                  <EventFields draft={editDraft} onChange={setEditDraft} packages={packages} lockedType={active.status !== "DRAFT" || active._count.registrations > 0} />
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
                    <span className="text-xs text-ink-muted">VIP: {rupiah(Number(active.vipPrice))} sudah termasuk {active.vipIncludedSubjects} mapel, +{rupiah(Number(active.vipExtraSubjectPrice))} per mapel tambahan.</span>
                    <AdminButton type="submit" variant="primary" icon="check" disabled={busy}>{busy ? "Menyimpan…" : "Simpan informasi"}</AdminButton>
                  </div>
                </form>
              )}

              {tab === "mapel" && (
                <div className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h3 className="font-semibold">Jadwal mapel</h3><p className="text-sm text-ink-muted">Peserta hanya melihat mapel sesuai jenjangnya. Jadwal dicek bentrok per jenjang.</p></div>
                    {active.eventType !== "TRY_OUT" && (editable || active.status === "PUBLISHED") ? <div className="flex flex-wrap items-center justify-end gap-2">{!editable && <span className="rounded-full bg-canvas px-3 py-1.5 text-xs text-ink-muted">Event terbit: mapel baru bisa ditambah, ubah/hapus perlu Draf</span>}<AdminButton variant="primary" icon="plus" onClick={() => openSubjectPanel()}>Tambah mapel</AdminButton></div> : <span className="rounded-full bg-canvas px-3 py-1.5 text-xs text-ink-muted">Jadikan draf dulu untuk mengubah mapel</span>}
                  </div>
                  {active.subjects.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">Belum ada mapel. Tambahkan minimal satu mapel agar event bisa diterbitkan.</div>
                  ) : (
                    <div className="grid gap-4 lg:grid-cols-2">
                      {subjectsByLevel.filter((l) => l.items.length > 0).map((level) => (
                        <div key={level.code} className="flex flex-col gap-2 rounded-2xl bg-canvas p-4">
                          <div className="flex items-center justify-between"><span className="text-sm font-semibold">{level.label}</span><span className="text-xs text-ink-muted">{level.items.length} mapel</span></div>
                          {level.items.map((item) => {
                            const s = wibParts(item.windowStartAt); const e = wibParts(item.windowEndAt);
                            return (
                              <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl bg-surface p-3">
                                <div className="flex min-w-0 flex-col">
                                  <span className="truncate text-sm font-semibold">{item.subject.name}</span>
                                  <span className="text-xs text-ink-muted">{fmtWib(item.windowStartAt, false)} · {s.time}–{e.time} WIB · {item.durationMinutes} menit · {item.questionCount} soal</span>
                                </div>
                                {editable && active.eventType !== "TRY_OUT" && <div className="flex flex-none gap-1">
                                  <button type="button" aria-label={`Ubah jadwal ${item.subject.name}`} onClick={() => openSubjectPanel(item)} className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-canvas hover:text-ink"><Icon name="edit" size={16} /></button>
                                  <button type="button" aria-label={`Hapus ${item.subject.name}`} onClick={() => removeSubject(item)} className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-danger-soft hover:text-danger"><Icon name="trash" size={16} /></button>
                                </div>}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === "syarat" && (
                <div className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h3 className="font-semibold">Persyaratan jalur Gratis</h3><p className="text-sm text-ink-muted">Instruksi dan tautan yang dilihat peserta Gratis saat mengunggah bukti.</p></div>
                    <AdminButton variant="primary" icon="check" disabled={busy || reqDraft.length !== 5} onClick={() => void saveRequirements()}>Simpan persyaratan</AdminButton>
                  </div>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {reqDraft.map((req) => (
                      <div key={req.id} className="flex flex-col gap-3 rounded-2xl bg-canvas p-4">
                        <div className="flex items-center gap-2"><span className="flex size-7 flex-none items-center justify-center rounded-full bg-brand-navy text-xs font-bold text-white">{req.sortOrder}</span><span className="text-sm font-semibold">{req.title}</span><span className="ml-auto text-xs text-ink-muted">{req.minFiles} bukti</span></div>
                        <TextArea rows={2} className="min-h-20 bg-surface" value={req.description ?? ""} onChange={(e) => setReqDraft((l) => l.map((r) => r.id === req.id ? { ...r, description: e.target.value } : r))} aria-label={`Instruksi ${req.title}`} />
                        <div className="grid gap-2 sm:grid-cols-[1fr_160px]">
                          <TextInput type="url" className="bg-surface" placeholder="Tautan resmi (https://…)" value={req.actionUrl ?? ""} onChange={(e) => setReqDraft((l) => l.map((r) => r.id === req.id ? { ...r, actionUrl: e.target.value } : r))} aria-label={`Tautan ${req.title}`} />
                          <TextInput className="bg-surface" maxLength={100} placeholder="Label tombol" value={req.actionLabel ?? ""} onChange={(e) => setReqDraft((l) => l.map((r) => r.id === req.id ? { ...r, actionLabel: e.target.value } : r))} aria-label={`Label tombol ${req.title}`} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Panel buat event */}
      <SidePanel open={createOpen} onClose={() => setCreateOpen(false)} title="Buat event baru" subtitle="Event dibuat sebagai draf. Semua jam dalam WIB." wide
        footer={<><AdminButton onClick={() => setCreateOpen(false)}>Batal</AdminButton><AdminButton variant="primary" icon="plus" type="submit" form="create-event" disabled={busy}>{busy ? "Membuat…" : "Buat event draf"}</AdminButton></>}>
        <form id="create-event" onSubmit={(e) => void create(e)} className="flex flex-col gap-5">
          <EventFields draft={createDraft} onChange={setCreateDraft} packages={packages} />
        </form>
      </SidePanel>

      {/* Panel tambah/ubah mapel */}
      <SidePanel open={!!subjectPanel} onClose={() => setSubjectPanel(null)} title={subjectPanel?.editingId ? "Ubah jadwal mapel" : "Tambah mapel"} subtitle="Pilih mapel resmi sesuai jenjang. Jam dalam WIB."
        footer={<><AdminButton onClick={() => setSubjectPanel(null)}>Batal</AdminButton><AdminButton variant="primary" icon="check" type="submit" form="subject-form" disabled={busy || !subjectPanel?.catalogId}>{busy ? "Menyimpan…" : "Simpan mapel"}</AdminButton></>}>
        {subjectPanel && active && (
          <form id="subject-form" onSubmit={(e) => void saveSubject(e)} className="flex flex-col gap-4">
            <Field label="Jenjang">{(id) => <SelectInput id={id} disabled={!!subjectPanel.editingId} value={subjectPanel.levelCode} onChange={(e) => setSubjectPanel({ ...subjectPanel, levelCode: e.target.value, catalogId: "", alsoLevels: [] })} options={levels.map((l) => ({ value: l.code, label: l.label }))} />}</Field>
            <Field label="Mata pelajaran">{(id) => <SelectInput id={id} required disabled={!!subjectPanel.editingId} value={subjectPanel.catalogId} onChange={(e) => setSubjectPanel({ ...subjectPanel, catalogId: e.target.value, alsoLevels: [] })} options={[{ value: "", label: "Pilih mata pelajaran…" }, ...catalog.filter((c) => c.educationLevel.code === subjectPanel.levelCode && (c.id === subjectPanel.catalogId || !active.subjects.some((s) => s.subject.id === c.id))).map((c) => ({ value: c.id, label: c.name }))]} />}</Field>
            {!subjectPanel.editingId && (() => {
              const item = catalog.find((c) => c.id === subjectPanel.catalogId);
              if (!item) return null;
              const others = levels.filter((l) => l.code !== subjectPanel.levelCode).map((l) => {
                const match = catalog.find((c) => c.educationLevel.code === l.code && c.name === item.name);
                const taken = !!match && active.subjects.some((s) => s.subject.id === match.id);
                return { ...l, available: !!match && !taken, note: !match ? "tidak ada di jenjang ini" : taken ? "sudah dijadwalkan" : "" };
              });
              if (!others.some((o) => o.available)) return null;
              return (
                <fieldset className="flex flex-col gap-2 rounded-2xl border border-line-soft p-3">
                  <legend className="px-1 text-[13px] font-semibold">Jadwalkan juga di jenjang lain (jam sama)</legend>
                  {others.map((o) => (
                    <label key={o.code} className={cx("flex items-center gap-2.5 text-sm", !o.available && "opacity-50")}>
                      <input type="checkbox" className="size-4 accent-brand-blue" disabled={!o.available} checked={subjectPanel.alsoLevels.includes(o.code)}
                        onChange={(e) => setSubjectPanel({ ...subjectPanel, alsoLevels: e.target.checked ? [...subjectPanel.alsoLevels, o.code] : subjectPanel.alsoLevels.filter((c) => c !== o.code) })} />
                      {item.name} · {o.label}{o.note && <span className="text-xs text-ink-muted">({o.note})</span>}
                    </label>
                  ))}
                </fieldset>
              );
            })()}
            <Field label="Tanggal ujian">{(id) => <TextInput id={id} required type="date" value={subjectPanel.date} onChange={(e) => setSubjectPanel({ ...subjectPanel, date: e.target.value })} />}</Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mulai (WIB)">{(id) => <TextInput id={id} required type="time" lang="en-GB" value={subjectPanel.start} onChange={(e) => setSubjectPanel({ ...subjectPanel, start: e.target.value })} />}</Field>
              <Field label="Selesai (WIB)">{(id) => <TextInput id={id} required type="time" lang="en-GB" value={subjectPanel.end} onChange={(e) => setSubjectPanel({ ...subjectPanel, end: e.target.value })} />}</Field>
            </div>
            <Field label="Jumlah soal">{(id) => <TextInput id={id} required type="number" min={1} max={200} value={subjectPanel.questionCount} onChange={(e) => setSubjectPanel({ ...subjectPanel, questionCount: Number(e.target.value) })} />}</Field>
            <p className="rounded-2xl bg-canvas p-3 text-[13px] text-ink-muted">Durasi: <b className="text-ink">{Math.max(0, minutesBetween(subjectPanel.start, subjectPanel.end))} menit</b>. Standar 120 menit (08.00–10.00); Penalaran Skolastik 90 menit. Peserta bisa mulai sampai 15 menit setelah jam mulai.</p>
          </form>
        )}
      </SidePanel>

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title ?? ""} text={confirm?.text ?? ""} confirmLabel={confirm?.label} danger={confirm?.danger} onConfirm={async () => { const c = confirm; setConfirm(null); if (c) await c.run(); }} />
    </div>
  );
}

/** Field informasi event, dipakai di panel buat dan tab Info. */
function EventFields({ draft, onChange, packages, lockedType = false }: { draft: EventDraft; onChange: (d: EventDraft) => void; packages: { id: string; name: string; subtests: string[][] }[]; lockedType?: boolean }) {
  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => onChange({ ...draft, [key]: value });
  const dates: Array<[keyof EventDraft, string]> = [["registrationOpenAt", "Pendaftaran dibuka"], ["registrationCloseAt", "Pendaftaran ditutup"], ["eventStartAt", "Ujian dimulai"], ["eventEndAt", "Ujian berakhir"]];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama event">{(id) => <TextInput id={id} required minLength={3} maxLength={150} placeholder="mis. NEO 2027" value={draft.name} onChange={(e) => set("name", e.target.value)} />}</Field>
        <Field label="Deskripsi singkat">{(id) => <TextInput id={id} maxLength={5000} placeholder="Tampil di kartu event peserta" value={draft.description} onChange={(e) => set("description", e.target.value)} />}</Field>
      </div>
      <Field label="Tautan grup event" hint="Opsional. Tampil sebagai tautan yang bisa diklik peserta di bawah label “Pendaftaran dibuka” pada halaman Event.">{(id) => <TextInput id={id} type="url" maxLength={2048} placeholder="https://chat.whatsapp.com/…" value={draft.groupLink} onChange={(e) => set("groupLink", e.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Tipe event" hint={lockedType ? "Tidak bisa diubah setelah terbit atau ada pendaftar." : undefined}>{(id) => <SelectInput id={id} disabled={lockedType} value={draft.eventType} onChange={(e) => { const eventType = e.target.value as EventDraft["eventType"]; onChange({ ...draft, eventType, scoringMethod: eventType === "TRY_OUT" ? "IRT_2PL" : draft.scoringMethod }); }} options={[{ value: "REGULER", label: "Reguler" }, { value: "TRY_OUT", label: "Try Out" }]} />}</Field>
        <Field label="Sistem penilaian" hint={draft.eventType === "TRY_OUT" ? "Try Out wajib IRT 2PL." : undefined}>{(id) => <SelectInput id={id} disabled={lockedType || draft.eventType === "TRY_OUT"} value={draft.scoringMethod} onChange={(e) => set("scoringMethod", e.target.value as EventDraft["scoringMethod"])} options={draft.eventType === "TRY_OUT" ? [{ value: "IRT_2PL", label: "IRT 2PL" }] : [{ value: "WEIGHTED", label: "Bobot Soal" }, { value: "IRT_2PL", label: "IRT 2PL" }]} />}</Field>
        {draft.eventType === "TRY_OUT" && <Field label="Paket soal Try Out" hint="Disusun di menu Try Out & IRT. Harus lengkap 160 soal.">{(id) => <SelectInput id={id} required disabled={lockedType} value={draft.tryoutPackageId} onChange={(e) => set("tryoutPackageId", e.target.value)} options={[{ value: "", label: "Pilih paket…" }, ...packages.map((p) => ({ value: p.id, label: `${p.name} (${p.subtests.flat().length}/160)` }))]} />}</Field>}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-ink-muted uppercase tracking-wide">Jadwal (WIB)</span>
        <div className="grid gap-4 sm:grid-cols-2">
          {dates.map(([key, label]) => <Field key={key} label={label}>{(id) => <TextInput id={id} required type="datetime-local" lang="en-GB" value={draft[key] as string} onChange={(e) => set(key, e.target.value as never)} />}</Field>)}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-ink-muted uppercase tracking-wide">Harga & batas mapel</span>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Harga VIP (Rp)" hint="Sudah termasuk 5 mapel">{(id) => <TextInput id={id} required type="number" min={0} step={1000} value={draft.vipPrice} onChange={(e) => set("vipPrice", e.target.value)} />}</Field>
          <Field label="Batas total mapel jalur Gratis" hint="5 mapel pertama gratis; mapel ke-6 sampai batas ini +Rp10.000/mapel">{(id) => <TextInput id={id} required type="number" min={5} max={20} value={draft.maxSubjectsFree} onChange={(e) => set("maxSubjectsFree", Number(e.target.value))} />}</Field>
          <Field label="Batas total mapel VIP" hint="Paket VIP sudah termasuk 5 mapel; tambahan +Rp10.000/mapel">{(id) => <TextInput id={id} required type="number" min={1} max={20} value={draft.maxSubjectsVip} onChange={(e) => set("maxSubjectsVip", Number(e.target.value))} />}</Field>
        </div>
      </div>
    </>
  );
}

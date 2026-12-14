"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";

type Requirement = { id: string; title: string; description: string | null; actionUrl: string | null; actionLabel: string | null; minFiles: number; sortOrder: number };
type CatalogSubject = { id: string; code: string; name: string; description: string | null; educationLevel: { code: string; name: string } };
type Competition = {
  id: string; name: string; slug: string; description: string | null; status: string;
  registrationOpenAt: string | null; registrationCloseAt: string | null; eventStartAt: string | null; eventEndAt: string | null;
  vipPrice: string | number; vipIncludedSubjects: number; vipExtraSubjectPrice: string | number;
  maxSubjectsFree: number; maxSubjectsVip: number; freeRegistrationEnabled: boolean; vipRegistrationEnabled: boolean;
  _count: { registrations: number };
  subjects: Array<{ id: string; windowStartAt: string; windowEndAt: string; durationMinutes: number; questionCount: number; subject: { id: string; code: string; name: string; educationLevel: { name: string; code: string } } }>;
  freeRequirements: Requirement[];
};
type EventDraft = { name: string; description: string; registrationOpenAt: string; registrationCloseAt: string; eventStartAt: string; eventEndAt: string; vipPrice: string; maxSubjectsFree: number; maxSubjectsVip: number };
const initialDraft = (): EventDraft => ({ name: "", description: "", registrationOpenAt: "", registrationCloseAt: "", eventStartAt: "", eventEndAt: "", vipPrice: "30000", maxSubjectsFree: 10, maxSubjectsVip: 10 });
const input = "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink";
const btn = "inline-flex min-h-10 items-center justify-center rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white disabled:opacity-50";
const dateValue = (value: string) => value ? new Date(value).toISOString().slice(0, 16) : "";
/** Pecah instant menjadi tanggal dan jam WIB (YYYY-MM-DD, HH:mm), tidak bergantung zona waktu browser. */
const wibParts = (value: string) => {
  const d = new Date(new Date(value).getTime() + 7 * 3600_000).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
};
/** Selisih menit antara dua jam HH:mm pada tanggal yang sama; 0 bila tidak valid. */
const subjectWindowMinutes = (start: string, end: string) => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  return eh * 60 + em - (sh * 60 + sm);
};
const eventDraft = (row: Competition): EventDraft => ({ name: row.name, description: row.description ?? "", registrationOpenAt: dateValue(row.registrationOpenAt ?? ""), registrationCloseAt: dateValue(row.registrationCloseAt ?? ""), eventStartAt: dateValue(row.eventStartAt ?? ""), eventEndAt: dateValue(row.eventEndAt ?? ""), vipPrice: String(row.vipPrice), maxSubjectsFree: row.maxSubjectsFree, maxSubjectsVip: row.maxSubjectsVip });

export function LiveEventManager() {
  const [rows, setRows] = useState<Competition[]>([]);
  const [subjectCatalog, setSubjectCatalog] = useState<CatalogSubject[]>([]);
  const [catalogSubjectId, setCatalogSubjectId] = useState("");
  const [draft, setDraft] = useState<EventDraft>(initialDraft());
  const [editDraft, setEditDraft] = useState<EventDraft | null>(null);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [subject, setSubject] = useState({ levelCode: "SMA", code: "", name: "", date: "", time: "08:00", endTime: "10:00", questionCount: 30 });
  const [editingSubjectId, setEditingSubjectId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [response, catalogResponse] = await Promise.all([
        fetch("/api/admin/competitions", { cache: "no-store" }),
        fetch("/api/admin/subjects", { cache: "no-store" }),
      ]);
      const [body, catalogBody] = await Promise.all([response.json(), catalogResponse.json()]);
      if (!response.ok) throw new Error(body.error?.message ?? "Daftar event gagal dimuat.");
      if (!catalogResponse.ok) throw new Error(catalogBody.error?.message ?? "Katalog mata pelajaran gagal dimuat.");
      setRows(body.competitions);
      setSubjectCatalog(catalogBody.subjects);
      const currentId = selected && body.competitions.some((row: Competition) => row.id === selected) ? selected : body.competitions[0]?.id ?? "";
      setSelected(currentId);
      const currentEvent = body.competitions.find((row: Competition) => row.id === currentId);
      setEditDraft(currentEvent ? eventDraft(currentEvent) : null);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Daftar event gagal dimuat."); }
    finally { setLoading(false); }
  }, [selected]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const save = async (url: string, method: "POST" | "PUT", body: unknown, successMessage: string) => {
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "Perubahan gagal disimpan.");
      setSuccess(successMessage); await load(); return result;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Perubahan gagal disimpan."); return null; }
    finally { setSaving(false); }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = {
      ...draft,
      vipPrice: draft.vipPrice,
      vipIncludedSubjects: 5,
      vipExtraSubjectPrice: "10000",
      maxSubjectsFree: Number(draft.maxSubjectsFree),
      maxSubjectsVip: Number(draft.maxSubjectsVip),
      freeRegistrationEnabled: true,
      vipRegistrationEnabled: true,
      freeRegistrationMode: "REVIEW",
      paymentExpiryMinutes: 60,
    };
    const result = await save("/api/admin/competitions", "POST", body, "Event draf berhasil dibuat. Tambahkan mapel dan lengkapi tautan persyaratan sebelum diterbitkan.");
    if (result?.competition?.id) {
      setSelected(result.competition.id);
      setEditDraft(eventDraft(result.competition as Competition));
    }
    if (result) setDraft(initialDraft());
  };

  const updateEvent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !editDraft) return;
    const result = await save(`/api/admin/competitions/${active.id}`, "PUT", {
      ...editDraft,
      registrationOpenAt: new Date(editDraft.registrationOpenAt).toISOString(),
      registrationCloseAt: new Date(editDraft.registrationCloseAt).toISOString(),
      eventStartAt: new Date(editDraft.eventStartAt).toISOString(),
      eventEndAt: new Date(editDraft.eventEndAt).toISOString(),
      vipPrice: editDraft.vipPrice,
      maxSubjectsFree: Number(editDraft.maxSubjectsFree),
      maxSubjectsVip: Number(editDraft.maxSubjectsVip),
    }, "Perubahan event tersimpan.");
    if (result?.competition) setEditDraft(eventDraft(result.competition as Competition));
  };

  const deleteSubject = async (item: { id: string; subject: { name: string } }) => {
    if (!active || !window.confirm(`Hapus jadwal ${item.subject.name}?`)) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await fetch(`/api/admin/competitions/${active.id}/subjects/${item.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "Jadwal mapel gagal dihapus.");
      setSuccess("Jadwal mapel dihapus."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Jadwal mapel gagal dihapus."); }
    finally { setSaving(false); }
  };

  const selectEvent = (row: Competition) => { setSelected(row.id); setEditDraft(eventDraft(row)); };
  const selectCatalogSubject = (id: string) => {
    setCatalogSubjectId(id);
    const item = subjectCatalog.find((entry) => entry.id === id);
    if (item) setSubject((current) => ({ ...current, code: item.code, name: item.name }));
  };

  const addSubject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !subject.date || !catalogSubjectId) return;
    const windowMinutes = subjectWindowMinutes(subject.time, subject.endTime);
    if (windowMinutes <= 0) { setError("Waktu selesai harus lebih besar dari waktu mulai."); return; }
    if (windowMinutes < 20) { setError("Jendela ujian minimal 20 menit."); return; }
    // Waktu dinyatakan dalam WIB secara eksplisit (+07:00), bukan zona waktu browser.
    const start = new Date(`${subject.date}T${subject.time}:00+07:00`);
    const close = new Date(start.getTime() + 15 * 60_000);
    const end = new Date(`${subject.date}T${subject.endTime}:00+07:00`);
    const result = await save(`/api/admin/competitions/${selected}/subjects`, "POST", {
      levelCode: subject.levelCode, code: subject.code.trim().toUpperCase(), name: subject.name, questionCount: subject.questionCount,
      durationMinutes: windowMinutes,
      windowStartAt: start.toISOString(), startCloseAt: close.toISOString(), windowEndAt: end.toISOString(),
    }, editingSubjectId ? "Jadwal mata pelajaran diperbarui." : "Mapel event tersimpan.");
    if (result) {
      setEditingSubjectId("");
      setCatalogSubjectId("");
      setSubject((current) => ({ ...current, code: "", name: "", questionCount: 30 }));
    }
  };

  const active = rows.find((row) => row.id === selected) ?? null;
  const updateRequirement = (id: string, patch: Partial<Requirement>) => setRows((current) => current.map((event) => event.id !== selected ? event : ({ ...event, freeRequirements: event.freeRequirements.map((req) => req.id === id ? { ...req, ...patch } : req) })));
  const saveRequirements = async () => {
    if (!active) return;
    await save(`/api/admin/competitions/${active.id}/requirements`, "PUT", { requirements: active.freeRequirements.map(({ id, description, actionUrl, actionLabel }) => ({ id, description: description ?? "", actionUrl: actionUrl ?? "", actionLabel: actionLabel ?? "" })) }, "Instruksi dan tautan persyaratan tersimpan untuk event ini.");
  };

  return <div className="flex flex-col gap-5">
    <PageHeader title="Kelola Event" subtitle="Kelola event, mapel, dan tautan persyaratan yang dipakai langsung oleh pendaftaran peserta." showBack={false} />
    {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    {success && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{success}</p>}

    <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
      <h2 className="text-lg font-bold">Buat event pendaftaran</h2>
      <p className="mt-1 text-sm text-ink-muted">Event dibuat sebagai draf. Event baru muncul ke peserta setelah jadwal dan mapel diisi lalu diterbitkan.</p>
      <form onSubmit={(event) => void create(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-ink-muted">Nama event<input required minLength={3} maxLength={150} className={`${input} mt-1`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        <label className="text-xs font-semibold text-ink-muted">Deskripsi<input maxLength={5000} className={`${input} mt-1`} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
        {(["registrationOpenAt", "registrationCloseAt", "eventStartAt", "eventEndAt"] as const).map((key) => <label key={key} className="text-xs font-semibold text-ink-muted">{{ registrationOpenAt: "Pendaftaran dibuka", registrationCloseAt: "Pendaftaran ditutup", eventStartAt: "Event dimulai", eventEndAt: "Event berakhir" }[key]}<input required type="datetime-local" className={`${input} mt-1`} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} /></label>)}
        <label className="text-xs font-semibold text-ink-muted">Harga dasar VIP (Rp)<input required type="number" min={0} className={`${input} mt-1`} value={draft.vipPrice} onChange={(e) => setDraft({ ...draft, vipPrice: e.target.value })} /></label>
        <label className="text-xs font-semibold text-ink-muted">Batas mapel Gratis<input required type="number" min={5} max={20} className={`${input} mt-1`} value={draft.maxSubjectsFree} onChange={(e) => setDraft({ ...draft, maxSubjectsFree: Number(e.target.value) })} /></label>
        <label className="text-xs font-semibold text-ink-muted">Batas mapel VIP<input required type="number" min={1} max={20} className={`${input} mt-1`} value={draft.maxSubjectsVip} onChange={(e) => setDraft({ ...draft, maxSubjectsVip: Number(e.target.value) })} /></label>
        <div className="sm:col-span-2"><button className={btn} disabled={saving}>{saving ? "Menyimpan…" : "Buat event draf"}</button></div>
      </form>
    </section>

    <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold">Event tersimpan</h2><p className="text-sm text-ink-muted">Daftar ini berasal dari Neon, bukan data contoh.</p></div><button type="button" className="rounded-xl border border-line px-4 py-2 text-sm font-semibold" onClick={() => void load()}>Muat ulang</button></div>
      {loading ? <p className="py-8 text-sm text-ink-muted">Memuat event…</p> : rows.length === 0 ? <div className="mt-4 rounded-2xl bg-canvas p-5 text-sm text-ink-muted">Belum ada event di database. Buat event draf di atas untuk mulai menyiapkan pendaftaran.</div> : <div className="mt-4 grid gap-3 lg:grid-cols-[260px_1fr]">
        <div className="flex flex-col gap-2">{rows.map((row) => <button key={row.id} type="button" onClick={() => selectEvent(row)} className={`rounded-xl border p-3 text-left ${selected === row.id ? "border-brand-blue bg-brand-blue-soft" : "border-line"}`}><span className="block font-semibold">{row.name}</span><span className="text-xs text-ink-muted">{row.status} · {row._count.registrations} pendaftar</span></button>)}</div>
        {active && editDraft && <div className="flex min-w-0 flex-col gap-5 rounded-2xl bg-canvas p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">{active.name}</h3><p className="text-xs text-ink-muted">{active.slug} · {active.subjects.length} mapel · {active.freeRequirements.length}/5 syarat Gratis</p></div><div className="flex flex-wrap gap-2">{active.status === "DRAFT" && <button type="button" className={btn} disabled={saving || active.subjects.length === 0 || active.freeRequirements.length !== 5} onClick={() => void save(`/api/admin/competitions/${active.id}/status`, "POST", { status: "PUBLISHED" }, "Event diterbitkan.")}>Terbitkan event</button>}{active.status === "PUBLISHED" && <><button type="button" className={btn} disabled={saving} onClick={() => void save(`/api/admin/competitions/${active.id}/status`, "POST", { status: "REGISTRATION_CLOSED" }, "Pendaftaran event dinonaktifkan.")}>Nonaktifkan pendaftaran</button><button type="button" className={`${btn} bg-surface !text-ink ring-1 ring-line`} disabled={saving} onClick={() => void save(`/api/admin/competitions/${active.id}/status`, "POST", { status: "DRAFT" }, "Event dikembalikan menjadi draf.")}>Simpan sebagai draf</button></>}{active.status === "REGISTRATION_CLOSED" && <button type="button" className={btn} disabled={saving} onClick={() => void save(`/api/admin/competitions/${active.id}/status`, "POST", { status: "PUBLISHED" }, "Pendaftaran event diaktifkan kembali.")}>Aktifkan pendaftaran</button>}</div></div>
          <form onSubmit={(event) => void updateEvent(event)} className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
            <h4 className="font-semibold sm:col-span-2">Edit informasi event</h4>
            <label className="text-xs font-semibold text-ink-muted">Nama event<input required minLength={3} maxLength={150} className={`${input} mt-1`} value={editDraft.name} onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })} /></label>
            <label className="text-xs font-semibold text-ink-muted">Deskripsi<input maxLength={5000} className={`${input} mt-1`} value={editDraft.description} onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })} /></label>
            {(["registrationOpenAt", "registrationCloseAt", "eventStartAt", "eventEndAt"] as const).map((key) => <label key={key} className="text-xs font-semibold text-ink-muted">{{ registrationOpenAt: "Pendaftaran dibuka", registrationCloseAt: "Pendaftaran ditutup", eventStartAt: "Event dimulai", eventEndAt: "Event berakhir" }[key]}<input required type="datetime-local" className={`${input} mt-1`} value={editDraft[key]} onChange={(e) => setEditDraft({ ...editDraft, [key]: e.target.value })} /></label>)}
            <label className="text-xs font-semibold text-ink-muted">Harga dasar VIP<input required type="number" min={0} className={`${input} mt-1`} value={editDraft.vipPrice} onChange={(e) => setEditDraft({ ...editDraft, vipPrice: e.target.value })} /></label>
            <label className="text-xs font-semibold text-ink-muted">Batas mapel Gratis<input required type="number" min={5} max={20} className={`${input} mt-1`} value={editDraft.maxSubjectsFree} onChange={(e) => setEditDraft({ ...editDraft, maxSubjectsFree: Number(e.target.value) })} /></label>
            <label className="text-xs font-semibold text-ink-muted">Batas mapel VIP<input required type="number" min={1} max={20} className={`${input} mt-1`} value={editDraft.maxSubjectsVip} onChange={(e) => setEditDraft({ ...editDraft, maxSubjectsVip: Number(e.target.value) })} /></label>
            <div className="sm:col-span-2"><button className={btn} disabled={saving}>{saving ? "Menyimpan…" : "Simpan perubahan event"}</button></div>
          </form>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-line bg-surface p-4"><h4 className="font-semibold">Mapel event</h4><ul className="mt-2 flex flex-col gap-2 text-sm">{active.subjects.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2"><span>{item.subject.name} · {item.subject.educationLevel.name} · {item.subject.code} · mulai {wibParts(item.windowStartAt).date} {wibParts(item.windowStartAt).time} – selesai {wibParts(item.windowEndAt).time} WIB · durasi {item.durationMinutes} menit</span>{(() => { const start = new Date(item.windowStartAt).getTime(); const end = new Date(item.windowEndAt).getTime(); const now = Date.now(); return <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-muted">{now < start ? "Akan datang" : now <= end ? "Sedang berlangsung" : "Selesai"}</span>; })()}{active.status === "DRAFT" && <button type="button" className="text-xs font-semibold text-danger underline" onClick={() => void deleteSubject(item)}>Hapus</button>}{active.status === "DRAFT" && <button type="button" className="text-xs font-semibold text-brand-blue-deep underline" onClick={() => { setEditingSubjectId(item.id); setCatalogSubjectId(item.subject.id); setSubject({ levelCode: item.subject.educationLevel.code, code: item.subject.code, name: item.subject.name, date: wibParts(item.windowStartAt).date, time: wibParts(item.windowStartAt).time, endTime: wibParts(item.windowEndAt).time, questionCount: item.questionCount }); }}>Edit jadwal</button>}</li>)}</ul>
              {active.status === "DRAFT" && <form onSubmit={(event) => void addSubject(event)} className="mt-4 grid gap-2 border-t border-line pt-3">
                <label className="text-xs font-semibold text-ink-muted">Jenjang<select className={`${input} mt-1`} disabled={!!editingSubjectId} value={subject.levelCode} onChange={(e) => { setCatalogSubjectId(""); setSubject({ ...subject, levelCode: e.target.value, code: "", name: "" }); }}><option value="SD">SD/MI</option><option value="SMP">SMP/MTs</option><option value="SMA">SMA/MA/SMK</option><option value="UNIVERSITAS">Universitas</option></select></label>
                <label className="text-xs font-semibold text-ink-muted">Mata pelajaran (sesuai jenjang)<select required className={`${input} mt-1`} disabled={!!editingSubjectId} value={catalogSubjectId} onChange={(e) => selectCatalogSubject(e.target.value)}><option value="">Pilih mata pelajaran…</option>{subjectCatalog.filter((item) => item.educationLevel.code === subject.levelCode && (item.id === catalogSubjectId || !active.subjects.some((added) => added.subject.id === item.id))).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-ink-muted">Kode<input readOnly className={`${input} mt-1 bg-canvas`} value={subject.code} placeholder="Pilih mapel dulu" /></label><label className="text-xs font-semibold text-ink-muted">Nama mapel<input readOnly className={`${input} mt-1 bg-canvas`} value={subject.name} placeholder="Pilih mapel dulu" /></label></div>
                <div className="grid grid-cols-3 gap-2"><label className="text-xs font-semibold text-ink-muted">Tanggal ujian<input required type="date" className={`${input} mt-1`} value={subject.date} onChange={(e) => setSubject({ ...subject, date: e.target.value })} /></label><label className="text-xs font-semibold text-ink-muted">Waktu mulai<input required type="time" className={`${input} mt-1`} value={subject.time} onChange={(e) => setSubject({ ...subject, time: e.target.value })} /></label><label className="text-xs font-semibold text-ink-muted">Waktu selesai<input required type="time" className={`${input} mt-1`} value={subject.endTime} onChange={(e) => setSubject({ ...subject, endTime: e.target.value })} /></label></div>
                <p className="text-xs text-ink-muted">Durasi jendela: {subjectWindowMinutes(subject.time, subject.endTime) > 0 ? `${subjectWindowMinutes(subject.time, subject.endTime)} menit (dihitung dari waktu mulai dan selesai, WIB)` : "waktu selesai harus lebih besar dari waktu mulai"}</p>
                <div className="flex flex-wrap gap-2"><button className={`${btn} mt-1`} disabled={saving || !catalogSubjectId}>{saving ? "Menyimpan…" : editingSubjectId ? "Simpan jadwal mapel" : "Tambah mapel"}</button>{editingSubjectId && <button type="button" className="mt-1 rounded-xl border border-line px-4 text-sm font-semibold" onClick={() => { setEditingSubjectId(""); setCatalogSubjectId(""); setSubject({ levelCode: "SMA", code: "", name: "", date: "", time: "08:00", endTime: "10:00", questionCount: 30 }); }}>Batal edit</button>}</div>
              </form>}
            </div>
            <div className="rounded-xl border border-line bg-surface p-4"><div className="flex items-center justify-between gap-2"><div><h4 className="font-semibold">Instruksi Gratis</h4><p className="text-xs text-ink-muted">Tautan dan instruksi berlaku hanya untuk event ini.</p></div><button type="button" className="text-sm font-semibold text-brand-blue-deep" disabled={saving || active.freeRequirements.length !== 5} onClick={() => void saveRequirements()}>Simpan</button></div>
              <div className="mt-3 flex flex-col gap-3">{active.freeRequirements.map((req) => <fieldset key={req.id} className="rounded-xl border border-line p-3"><legend className="px-1 text-xs font-bold">{req.sortOrder}. {req.title} · {req.minFiles} bukti</legend><textarea required minLength={5} maxLength={1000} className={`${input} min-h-16 py-2`} value={req.description ?? ""} onChange={(e) => updateRequirement(req.id, { description: e.target.value })} /><input type="url" className={`${input} mt-2`} placeholder={{ 1: "Link Instagram resmi (HTTPS)", 2: "Link Twibbon resmi (HTTPS)", 3: "Link postingan komentar (HTTPS)", 4: "Link poster resmi untuk Story (HTTPS)", 5: "Link poster resmi untuk dibagikan (HTTPS)" }[req.sortOrder] ?? "Tautan resmi (HTTPS)"} value={req.actionUrl ?? ""} onChange={(e) => updateRequirement(req.id, { actionUrl: e.target.value })} /><input className={`${input} mt-2`} maxLength={100} placeholder="Label tombol tautan" value={req.actionLabel ?? ""} onChange={(e) => updateRequirement(req.id, { actionLabel: e.target.value })} /></fieldset>)}</div>
            </div>
          </div>
          {active.status === "DRAFT" && active.subjects.length === 0 && <p className="text-xs text-warning">Event belum dapat diterbitkan sampai minimal satu mapel ditambahkan.</p>}
        </div>}
      </div>}
    </section>
  </div>;
}

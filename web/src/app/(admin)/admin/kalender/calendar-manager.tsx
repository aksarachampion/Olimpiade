"use client";

import { useEffect, useMemo, useState } from "react";
import { AdminButton, StatusPill } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { readJson } from "@/lib/read-json";

type Category = "REGISTRATION_OPENING" | "REGISTRATION_CLOSING" | "PAYMENT_PERIOD" | "SUBJECT_SELECTION" | "PARTICIPANT_ANNOUNCEMENT" | "COMPETITION_EXAM" | "RESULT_ANNOUNCEMENT" | "CERTIFICATE_DISTRIBUTION" | "OTHER";
type Agenda = { id: string; title: string; category: Category; startAt: string; endAt: string; description: string | null; status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"; audience: "INTERNAL" | "PARTICIPANTS"; note: string | null; createdBy?: { name: string }; updatedBy?: { name: string }; source?: "MANUAL" | "EVENT" | "UJIAN"; readOnly?: boolean; };
type FormData = { id?: string; title: string; category: Category; startDate: string; startTime: string; endDate: string; endTime: string; description: string; status: Agenda["status"]; audience: Agenda["audience"]; note: string };

const categories: Array<{ id: Category; label: string; color: string }> = [
  { id: "REGISTRATION_OPENING", label: "Pembukaan pendaftaran", color: "bg-blue-500" },
  { id: "REGISTRATION_CLOSING", label: "Penutupan pendaftaran", color: "bg-rose-500" },
  { id: "PAYMENT_PERIOD", label: "Periode pembayaran", color: "bg-amber-500" },
  { id: "SUBJECT_SELECTION", label: "Pemilihan mata pelajaran", color: "bg-violet-500" },
  { id: "PARTICIPANT_ANNOUNCEMENT", label: "Pengumuman peserta", color: "bg-cyan-500" },
  { id: "COMPETITION_EXAM", label: "Jadwal perlombaan / ujian", color: "bg-emerald-500" },
  { id: "RESULT_ANNOUNCEMENT", label: "Pengumuman hasil", color: "bg-fuchsia-500" },
  { id: "CERTIFICATE_DISTRIBUTION", label: "Pembagian sertifikat", color: "bg-lime-600" },
  { id: "OTHER", label: "Agenda lainnya", color: "bg-slate-500" },
];
const statusLabels = { SCHEDULED: "Terjadwal", IN_PROGRESS: "Berlangsung", COMPLETED: "Selesai", CANCELLED: "Dibatalkan" };
const emptyForm = (date: string): FormData => ({ title: "", category: "OTHER", startDate: date, startTime: "09:00", endDate: date, endTime: "10:00", description: "", status: "SCHEDULED", audience: "INTERNAL", note: "" });
const categoryName = (value: Category) => categories.find((item) => item.id === value)?.label ?? value;
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const apiLocal = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`).toISOString();
const fromApi = (value: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
};
const formatTime = (value: string) => new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
const monthTitle = (date: Date) => new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(date);

/** "Hari ini" menurut WIB — sama di server (UTC) dan browser, jadi tidak memicu hydration error. */
const jakartaToday = () => fromApi(new Date().toISOString()).date;

export function CalendarManager() {
  const [month, setMonth] = useState(() => {
    const [y, m] = jakartaToday().split("-").map(Number);
    return new Date(y, m - 1, 1);
  });
  const [view, setView] = useState<"month" | "week" | "day">("month");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "MANUAL" | "EVENT" | "UJIAN">("ALL");
  const [statusFilter, setStatusFilter] = useState<Agenda["status"] | "ALL">("ALL");
  const [agendas, setAgendas] = useState<Agenda[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Category | "ALL">("ALL");
  const [selectedDate, setSelectedDate] = useState(jakartaToday);
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState<FormData | null>(null);
  const [saving, setSaving] = useState(false);

  const range = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const mondayOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(first); gridStart.setDate(first.getDate() - mondayOffset);
    const days = view === "month" ? 42 : view === "day" ? 1 : 7;
    if (view === "week") {
      const today = new Date(selectedDate + "T12:00:00");
      const offset = (today.getDay() + 6) % 7;
      gridStart.setTime(today.getTime()); gridStart.setDate(today.getDate() - offset);
    }
    if (view === "day") gridStart.setTime(new Date(selectedDate + "T12:00:00").getTime());
    const dates = Array.from({ length: days }, (_, index) => { const date = new Date(gridStart); date.setDate(gridStart.getDate() + index); return date; });
    return { dates, start: `${dateKey(dates[0])}T00:00:00+07:00`, end: `${dateKey(dates[dates.length - 1])}T23:59:59+07:00` };
  }, [month, view, selectedDate]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => setLoading(true), 0);
    const params = new URLSearchParams({ start: range.start, end: range.end });
    if (filter !== "ALL") params.set("category", filter);
    fetch(`/api/calendar?${params}`, { signal: controller.signal })
      .then(async (response) => { const body = await readJson<{ agendas: Agenda[] }>(response); if (!response.ok) throw new Error(body.error?.message ?? "Kalender gagal dimuat."); return body; })
      .then((body) => { setAgendas(body.agendas); setError(""); })
      .catch((cause: unknown) => { if (cause instanceof Error && cause.name !== "AbortError") setError(cause.message); })
      .finally(() => setLoading(false));
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [range, filter, reloadKey]);

  const visibleAgendas = agendas.filter((item) => (filter === "ALL" || item.category === filter) && (sourceFilter === "ALL" || (item.source ?? "MANUAL") === sourceFilter) && (statusFilter === "ALL" || item.status === statusFilter));
  const selectedAgendas = visibleAgendas.filter((item) => fromApi(item.startAt).date <= selectedDate && fromApi(item.endAt).date >= selectedDate);
  const patchForm = (field: keyof FormData, value: string) => setForm((current) => current ? { ...current, [field]: value } : current);

  const editAgenda = (agenda: Agenda) => {
    const start = fromApi(agenda.startAt); const end = fromApi(agenda.endAt);
    setSelectedDate(start.date);
    setForm({ id: agenda.id, title: agenda.title, category: agenda.category, startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time, description: agenda.description ?? "", status: agenda.status, audience: agenda.audience, note: agenda.note ?? "" });
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!form) return;
    if (apiLocal(form.endDate, form.endTime) < apiLocal(form.startDate, form.startTime)) { setError("Waktu selesai tidak boleh mendahului waktu mulai."); return; }
    setSaving(true); setError("");
    const payload = { title: form.title, category: form.category, startAt: apiLocal(form.startDate, form.startTime), endAt: apiLocal(form.endDate, form.endTime), description: form.description || null, status: form.status, audience: form.audience, note: form.note || null };
    try {
      const response = await fetch(form.id ? `/api/calendar/${form.id}` : "/api/calendar", { method: form.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await readJson(response); if (!response.ok) throw new Error(body.error?.message ?? "Agenda gagal disimpan.");
      setForm(null); setMonth(new Date(`${form.startDate}T12:00:00`)); setSelectedDate(form.startDate);
      // Muat ulang lewat effect (rentang grid + filter yang sama), bukan fetch terpisah yang bisa menimpa.
      setReloadKey((k) => k + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Agenda gagal disimpan."); }
    finally { setSaving(false); }
  };

  const removeAgenda = async (agenda: Agenda) => {
    if (!window.confirm(`Hapus agenda “${agenda.title}”?`)) return;
    const response = await fetch(`/api/calendar/${agenda.id}`, { method: "DELETE" }).catch(() => null);
    if (!response) { setError("Agenda gagal dihapus. Periksa koneksi lalu coba lagi."); return; }
    const body = await readJson(response);
    if (!response.ok) { setError(body.error?.message ?? "Agenda gagal dihapus."); return; }
    setAgendas((current) => current.filter((item) => item.id !== agenda.id)); setForm(null);
  };

  const shift = (direction: number) => {
    if (view === "month") setMonth((current) => new Date(current.getFullYear(), current.getMonth() + direction, 1));
    else if (view === "day") { const next = new Date(`${selectedDate}T12:00:00`); next.setDate(next.getDate() + direction); setSelectedDate(dateKey(next)); }
    else { const next = new Date(`${selectedDate}T12:00:00`); next.setDate(next.getDate() + direction * 7); setSelectedDate(dateKey(next)); }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Kalender Agenda" subtitle="Atur jadwal Olimpiade dan tentukan agenda yang dapat dilihat peserta." showBack={false} />
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
      <section className="flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><AdminButton onClick={() => shift(-1)}>‹</AdminButton><h2 className="min-w-[180px] text-center text-lg font-bold capitalize">{view === "month" ? monthTitle(month) : view === "day" ? new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(new Date(`${selectedDate}T12:00:00`)) : `Pekan ${selectedDate}`}</h2><AdminButton onClick={() => shift(1)}>›</AdminButton><AdminButton variant="secondary" onClick={() => { const today = jakartaToday(); setMonth(new Date(`${today}T12:00:00`)); setSelectedDate(today); }}>Hari ini</AdminButton></div>
          <div className="flex gap-2"><select value={filter} onChange={(event) => setFilter(event.target.value as Category | "ALL")} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"><option value="ALL">Semua kategori</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select><select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"><option value="ALL">Semua sumber</option><option value="MANUAL">Agenda manual</option><option value="EVENT">Jadwal event</option><option value="UJIAN">Jadwal ujian</option></select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"><option value="ALL">Semua status</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><div className="flex rounded-xl border border-line p-1"><button className={`rounded-lg px-3 py-1.5 text-sm ${view === "month" ? "bg-brand-navy text-white" : "text-ink-muted"}`} onClick={() => setView("month")}>Bulan</button><button className={`rounded-lg px-3 py-1.5 text-sm ${view === "week" ? "bg-brand-navy text-white" : "text-ink-muted"}`} onClick={() => setView("week")}>Minggu</button><button className={`rounded-lg px-3 py-1.5 text-sm ${view === "day" ? "bg-brand-navy text-white" : "text-ink-muted"}`} onClick={() => setView("day")}>Harian</button></div><AdminButton variant="primary" onClick={() => setForm(emptyForm(selectedDate))}>+ Agenda</AdminButton></div>
        </div>
        <div className={`${view === "day" ? "hidden" : "grid"} grid-cols-7 border-b border-line-soft pb-2 text-center text-xs font-bold text-ink-muted`}>{["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((day) => <span key={day}>{day}</span>)}</div>
        <div className={`${view === "day" ? "grid-cols-1" : "grid-cols-7"} grid overflow-hidden rounded-2xl border border-line-soft`}>
          {range.dates.map((date) => { const key = dateKey(date); const items = visibleAgendas.filter((agenda) => fromApi(agenda.startAt).date <= key && fromApi(agenda.endAt).date >= key); const out = view === "month" && date.getMonth() !== month.getMonth(); return <button key={key} type="button" onClick={() => { setSelectedDate(key); if (out) setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setForm(null); }} className={`min-h-[94px] border-r border-b border-line-soft p-2 text-left transition hover:bg-canvas sm:min-h-[116px] ${key === selectedDate ? "bg-brand-blue/5 ring-1 ring-inset ring-brand-blue" : "bg-surface"} ${out ? "opacity-45" : ""}`}><span className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-semibold ${key === jakartaToday() ? "bg-brand-blue text-white" : ""}`}>{date.getDate()}</span><span className="mt-1 flex flex-col gap-1">{items.slice(0, 2).map((item) => <span key={item.id} title={item.title} className="flex items-center gap-1 truncate text-[10px] font-semibold sm:text-xs"><i className={`size-1.5 flex-none rounded-full ${categories.find((category) => category.id === item.category)?.color}`} />{item.title}</span>)}{items.length > 2 && <span className="text-[10px] text-ink-muted">+{items.length - 2} agenda</span>}</span></button>; })}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2">{categories.map((item) => <span key={item.id} className="flex items-center gap-1.5 text-[11px] text-ink-muted"><i className={`size-2 rounded-full ${item.color}`} />{item.label}</span>)}</div>
      </section>
      <section className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <div className="rounded-3xl bg-surface p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Agenda {new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(new Date(`${selectedDate}T12:00:00`))}</h3><AdminButton variant="secondary" onClick={() => setForm(emptyForm(selectedDate))}>Tambah</AdminButton></div>{loading && <p className="py-5 text-sm text-ink-muted">Memuat agenda…</p>}{!loading && selectedAgendas.length === 0 && <p className="py-5 text-sm text-ink-muted">Belum ada agenda pada tanggal ini.</p>}<div className="flex flex-col gap-2">{selectedAgendas.map((agenda) => <article key={agenda.id} className="flex items-start justify-between gap-3 rounded-2xl border border-line-soft p-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`size-2 rounded-full ${categories.find((item) => item.id === agenda.category)?.color}`} /><span className="font-semibold">{agenda.title}</span><StatusPill status={agenda.status} label={statusLabels[agenda.status]} /><span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-muted">{agenda.source === "EVENT" ? "Jadwal event" : agenda.source === "UJIAN" ? "Jadwal ujian" : "Manual"}</span></div><p className="mt-1 text-xs text-ink-muted">{categoryName(agenda.category)} · {formatTime(agenda.startAt)}–{formatTime(agenda.endAt)} · {agenda.audience === "PARTICIPANTS" ? "Terlihat peserta" : "Internal"}</p>{agenda.description && <p className="mt-2 text-sm text-ink-muted">{agenda.description}</p>}</div>{agenda.readOnly ? <span className="flex-none text-xs text-ink-muted">Diatur dari {agenda.source === "UJIAN" ? "halaman ujian" : "halaman Event"}</span> : <div className="flex flex-none gap-1"><AdminButton variant="secondary" onClick={() => editAgenda(agenda)}>Ubah</AdminButton><AdminButton variant="danger" onClick={() => void removeAgenda(agenda)}>Hapus</AdminButton></div>}</article>)}</div></div>
        {form && <form onSubmit={save} className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><h3 className="text-lg font-bold">{form.id ? "Ubah agenda" : "Agenda baru"}</h3><button type="button" onClick={() => setForm(null)} aria-label="Tutup" className="size-10 rounded-xl text-ink-muted hover:bg-canvas">×</button></div><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Nama kegiatan<input required minLength={3} maxLength={180} value={form.title} onChange={(e) => patchForm("title", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Kategori<select value={form.category} onChange={(e) => patchForm("category", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink">{categories.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Status<select value={form.status} onChange={(e) => patchForm("status", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink">{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><div className="grid gap-3 sm:grid-cols-2"><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Tanggal mulai<input required type="date" value={form.startDate} onChange={(e) => patchForm("startDate", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Jam mulai<input required type="time" value={form.startTime} onChange={(e) => patchForm("startTime", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Tanggal selesai<input required type="date" value={form.endDate} onChange={(e) => patchForm("endDate", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Jam selesai<input required type="time" value={form.endTime} onChange={(e) => patchForm("endTime", e.target.value)} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label></div><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Deskripsi<textarea value={form.description} onChange={(e) => patchForm("description", e.target.value)} rows={3} maxLength={3000} className="rounded-xl border border-line bg-surface p-3 text-sm text-ink" /></label><label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">Keterangan tambahan<input value={form.note} onChange={(e) => patchForm("note", e.target.value)} maxLength={1000} className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink" /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.audience === "PARTICIPANTS"} onChange={(e) => patchForm("audience", e.target.checked ? "PARTICIPANTS" : "INTERNAL")} className="size-4 accent-brand-blue" />Tampilkan agenda untuk peserta</label><div className="flex gap-2"><AdminButton type="submit" variant="primary" disabled={saving}>{saving ? "Menyimpan…" : "Simpan agenda"}</AdminButton><AdminButton type="button" variant="secondary" onClick={() => setForm(null)}>Batal</AdminButton></div></form>}
      </section>
    </div>
  );
}

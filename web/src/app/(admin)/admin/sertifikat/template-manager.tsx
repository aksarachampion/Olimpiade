"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AdminButton, ConfirmDialog, Field, SelectInput, SidePanel, StatusPill, TextInput, Toggle, useToast } from "@/components/admin/kit";
import { Badge, Card, Note, cx } from "@/components/ui/primitives";
import {
  CERTIFICATE_FIELD_KEYS,
  CERTIFICATE_FIELD_LABELS,
  SAMPLE_CERTIFICATE_DATA,
  defaultCertificateLayout,
  type CertificateField,
  type CertificateFieldKey,
  type CertificateLayout,
} from "@/lib/certificate-layout";
import { readJson } from "@/lib/read-json";
import { EventFilter, LoadError, apiFetch, errorMessage, fmtDateTime, type Competition } from "../_hasil/shared";

type TemplateType = "WINNER" | "PARTICIPATION";
type Template = {
  id: string;
  competitionId: string;
  type: TemplateType;
  name: string;
  isActive: boolean;
  builtin: boolean;
  background: "ok" | "missing" | "builtin";
  layout: CertificateLayout;
  certificateCount: number;
  updatedAt: string;
};

const TYPES: { value: TemplateType; label: string; hint: string }[] = [
  { value: "WINNER", label: "Pemenang", hint: "Gold, Silver, Bronze" },
  { value: "PARTICIPATION", label: "Partisipasi", hint: "Peserta Aktif" },
];
const BASE = "/api/admin/certificates/templates";
const MAX_BYTES = 4 * 1024 * 1024;

/** Kirim multipart (unggah latar); error server diubah jadi Error berpesan ramah. */
async function sendForm<T>(url: string, form: FormData): Promise<T> {
  const response = await fetch(url, { method: "POST", body: form, cache: "no-store" });
  const body = await readJson<T>(response);
  if (!response.ok || body.error) {
    const fields = (body.error as { fields?: Record<string, string> } | undefined)?.fields;
    throw new Error((fields && Object.values(fields)[0]) || body.error?.message || "Unggahan gagal. Coba lagi.");
  }
  return body as T;
}

async function sendJson<T>(url: string, method: "PATCH" | "DELETE", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await readJson<T>(response);
  if (!response.ok || json.error) {
    const fields = (json.error as { fields?: Record<string, string> } | undefined)?.fields;
    throw new Error((fields && Object.values(fields)[0]) || json.error?.message || "Permintaan gagal. Coba lagi.");
  }
  return json as T;
}

/** PDF pratinjau sebagai object URL (dibuat oleh pembuat PDF server yang sama dengan unduhan peserta). */
async function fetchPreview(id: string, layout?: CertificateLayout) {
  const response = await fetch(`${BASE}/${id}/preview`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(layout ? { layout } : {}),
  });
  if (!response.ok) {
    const body = await readJson(response);
    throw new Error(body.error?.message || "Pratinjau gagal dibuat.");
  }
  return { url: URL.createObjectURL(await response.blob()), design: response.headers.get("X-Certificate-Design") };
}

function checkFile(file: File | null) {
  if (!file) return "Pilih gambar latar.";
  if (!["image/png", "image/jpeg"].includes(file.type)) return "Gambar latar harus PNG atau JPG.";
  if (file.size > MAX_BYTES) return "Ukuran gambar latar maksimal 4 MB.";
  return "";
}

export function TemplateManager({ competitions, eventId }: { competitions: Competition[]; eventId: string }) {
  const toast = useToast();
  const [localEvent, setLocalEvent] = useState("");
  const competitionId = eventId || localEvent || competitions[0]?.id || "";
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [creating, setCreating] = useState<TemplateType | null>(null);
  const [editing, setEditing] = useState<Template | null>(null);
  const [preview, setPreview] = useState<{ name: string; url: string; design: string | null } | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  const replaceFor = useRef<Template | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const body = await apiFetch<{ templates: Template[] }>(`${BASE}?competitionId=${id}`);
      setTemplates(body.templates);
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Template sertifikat gagal dimuat."));
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(competitionId), 0);
    return () => window.clearTimeout(t);
  }, [competitionId, load]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    try {
      await fn();
      toast(success, "success");
      await load(competitionId);
      return true;
    } catch (err) {
      toast(errorMessage(err, "Tindakan gagal."), "danger");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function openPreview(t: Template) {
    setBusy(`preview:${t.id}`);
    try {
      const p = await fetchPreview(t.id);
      setPreview({ name: t.name, ...p });
    } catch (err) {
      toast(errorMessage(err, "Pratinjau gagal dibuat."), "danger");
    } finally {
      setBusy("");
    }
  }

  function pickReplacement(t: Template) {
    replaceFor.current = t;
    replaceInput.current?.click();
  }

  async function onReplaceFile(file: File | null) {
    const t = replaceFor.current;
    if (replaceInput.current) replaceInput.current.value = "";
    if (!t || !file) return;
    const problem = checkFile(file);
    if (problem) return toast(problem, "danger");
    const form = new FormData();
    form.set("file", file);
    await run(`bg:${t.id}`, () => sendForm(`${BASE}/${t.id}/background`, form), `Gambar latar "${t.name}" diganti.`);
  }

  const eventName = competitions.find((c) => c.id === competitionId)?.name ?? "";

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight">Template sertifikat</h2>
          <p className="text-sm text-ink-muted">
            Satu template aktif per tipe. Penerbitan memakai template aktif; tanpa template aktif dipakai desain bawaan Aksara Champion.
          </p>
        </div>
        {!eventId && competitions.length > 1 && <EventFilter competitions={competitions} value={competitionId} onChange={setLocalEvent} />}
      </div>

      <input ref={replaceInput} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => void onReplaceFile(e.target.files?.[0] ?? null)} />

      {!competitionId && <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada event.</p>}
      {error && <LoadError message={error} onRetry={() => void load(competitionId)} />}

      {competitionId && (
        <div className="grid gap-3 lg:grid-cols-2">
          {TYPES.map((type) => {
            const list = (templates ?? []).filter((t) => t.type === type.value);
            const active = list.find((t) => t.isActive);
            return (
              <Card key={type.value} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex flex-col">
                    <span className="font-semibold">Sertifikat {type.label}</span>
                    <span className="text-xs text-ink-muted">
                      {type.hint} · {eventName}
                    </span>
                  </span>
                  <AdminButton icon="plus" onClick={() => setCreating(type.value)}>
                    Tambah
                  </AdminButton>
                </div>
                {templates && !active && (
                  <Note tone="warning">
                    {list.some((t) => !t.builtin && t.background === "ok")
                      ? <>Template sudah diunggah tapi belum aktif. Klik <b>Aktifkan</b> pada template yang ingin dipakai; sampai itu, sertifikat {type.label} memakai desain bawaan.</>
                      : <>Belum ada template aktif: sertifikat {type.label} memakai desain bawaan.</>}
                  </Note>
                )}
                {active && active.background !== "ok" && (
                  <Note tone="warning">Gambar latar template aktif tidak ditemukan, jadi sertifikat memakai desain bawaan. Ganti latarnya atau aktifkan template lain.</Note>
                )}
                {!templates && !error && <p className="text-sm text-ink-muted">Memuat…</p>}
                {templates && list.length === 0 && <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada template {type.label}.</p>}
                <ul className="flex flex-col gap-2">
                  {list.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-canvas p-3 text-sm">
                      <span className="flex h-14 w-20 flex-none items-center justify-center overflow-hidden rounded-xl bg-surface text-[10px] text-ink-muted">
                        {t.background === "ok" ? (
                          // eslint-disable-next-line @next/next/no-img-element -- gambar privat dari API admin
                          <img src={`${BASE}/${t.id}/background?v=${encodeURIComponent(t.updatedAt)}`} alt="" className="size-full object-cover" />
                        ) : t.builtin ? (
                          "Bawaan"
                        ) : (
                          "Tanpa latar"
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate font-medium">{t.name}</span>
                        <span className="flex flex-wrap items-center gap-1">
                          <StatusPill status={t.isActive ? "ACTIVE" : "INACTIVE"} />
                          {t.builtin && <Badge tone="gray">Desain bawaan</Badge>}
                          {t.background === "missing" && <Badge tone="red">Latar tidak ditemukan</Badge>}
                          {t.certificateCount > 0 && <Badge tone="blue">{t.certificateCount} sertifikat</Badge>}
                        </span>
                        <span className="text-[11px] text-ink-muted">Diubah {fmtDateTime(t.updatedAt)}</span>
                      </span>
                      <span className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto">
                        <AdminButton variant="ghost" icon="eye" className="min-h-9 px-3 text-[13px]" aria-label={`Pratinjau ${t.name}`} onClick={() => void openPreview(t)}>Pratinjau</AdminButton>
                        {!t.builtin && t.background === "ok" && <AdminButton variant="ghost" icon="edit" className="min-h-9 px-3 text-[13px]" aria-label={`Atur tata letak ${t.name}`} onClick={() => setEditing(t)}>Atur teks</AdminButton>}
                        <AdminButton variant="ghost" icon="image" className="min-h-9 px-3 text-[13px]" aria-label={t.builtin ? `Unggah latar untuk ${t.name}` : `Ganti latar ${t.name}`} onClick={() => pickReplacement(t)}>{t.builtin ? "Unggah latar" : "Ganti latar"}</AdminButton>
                        {!t.builtin && (
                          <AdminButton
                            variant={t.isActive ? "secondary" : "primary"}
                            icon={t.isActive ? undefined : "check"}
                            className="min-h-9 px-3.5 text-[13px]"
                            disabled={!!busy || (!t.isActive && t.background !== "ok")}
                            title={!t.isActive && t.background !== "ok" ? "Unggah gambar latar dulu" : undefined}
                            onClick={() =>
                              void run(
                                `act:${t.id}`,
                                () => apiFetch(`${BASE}/${t.id}/activate`, { method: "POST", body: { active: !t.isActive } }),
                                t.isActive ? `"${t.name}" dinonaktifkan. Penerbitan berikutnya memakai desain bawaan bila tidak ada template aktif lain.` : `"${t.name}" aktif untuk sertifikat ${type.label}.`,
                              )
                            }
                          >
                            {t.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </AdminButton>
                        )}
                        {t.certificateCount === 0 && <AdminButton variant="ghost" icon="trash" className="min-h-9 px-3 text-[13px] text-danger hover:text-danger" aria-label={`Hapus ${t.name}`} onClick={() => setDeleting(t)}>Hapus</AdminButton>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {creating && (
        <CreatePanel
          type={creating}
          competitionId={competitionId}
          eventName={eventName}
          onClose={() => setCreating(null)}
          onCreated={async () => {
            setCreating(null);
            await load(competitionId);
          }}
        />
      )}

      {editing && (
        <LayoutEditor
          key={editing.id}
          template={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load(competitionId);
          }}
        />
      )}

      <SidePanel open={!!preview} onClose={() => setPreview(null)} wide title={preview ? `Pratinjau: ${preview.name}` : ""} subtitle="Data contoh, bukan sertifikat sah">
        {preview && (
          <div className="flex h-full flex-col gap-3">
            {preview.design === "default" && <Note tone="warning">Template ini belum punya gambar latar yang bisa dipakai, jadi pratinjau memakai desain bawaan.</Note>}
            <iframe title="Pratinjau sertifikat" src={preview.url} className="min-h-[420px] w-full flex-1 rounded-2xl border border-line-soft" />
          </div>
        )}
      </SidePanel>

      {deleting && (
        <ConfirmDialog
          open
          onClose={() => setDeleting(null)}
          title={`Hapus template "${deleting.name}"?`}
          text="Template dan gambar latarnya dihapus permanen. Template yang sudah dipakai sertifikat tidak bisa dihapus."
          confirmLabel="Hapus template"
          danger
          onConfirm={() => {
            const t = deleting;
            setDeleting(null);
            void run(`del:${t.id}`, () => sendJson(`${BASE}/${t.id}`, "DELETE"), `Template "${t.name}" dihapus.`);
          }}
        />
      )}
    </section>
  );
}

function CreatePanel({ type, competitionId, eventName, onClose, onCreated }: { type: TemplateType; competitionId: string; eventName: string; onClose: () => void; onCreated: () => Promise<void> }) {
  const toast = useToast();
  const label = TYPES.find((t) => t.value === type)!.label;
  const [name, setName] = useState(`Sertifikat ${label}`);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit() {
    const p = name.trim().length < 3 ? "Nama template minimal 3 karakter." : checkFile(file);
    setProblem(p);
    if (p) return;
    const form = new FormData();
    form.set("competitionId", competitionId);
    form.set("type", type);
    form.set("name", name.trim());
    form.set("file", file!);
    setBusy(true);
    try {
      const created = await sendForm<{ template?: { activated?: boolean } }>(BASE, form);
      toast(created.template?.activated ? "Template dibuat dan langsung aktif. Atur posisi teks lewat Atur teks, lalu cek Pratinjau." : "Template dibuat (nonaktif, karena sudah ada template aktif). Klik Aktifkan bila ingin memakainya.", "success");
      await onCreated();
    } catch (err) {
      setProblem(errorMessage(err, "Template gagal dibuat."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`Template sertifikat ${label}`}
      subtitle={eventName}
      footer={
        <>
          <AdminButton variant="ghost" onClick={onClose}>
            Batal
          </AdminButton>
          <AdminButton variant="primary" icon="plus" disabled={busy} onClick={() => void submit()}>
            {busy ? "Mengunggah…" : "Buat template"}
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nama template">{(id) => <TextInput id={id} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Gambar latar" hint="PNG atau JPG, maks. 4 MB. Disarankan ukuran A4 (3508×2480 px landscape atau 2480×3508 px portrait) tanpa teks nama/nomor; teks diisi otomatis.">
          {(id) => (
            <input
              id={id}
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-sm file:mr-3 file:rounded-full file:border-0 file:bg-canvas file:px-4 file:py-2 file:text-sm file:font-medium"
            />
          )}
        </Field>
        {problem && <Note tone="warning">{problem}</Note>}
        <Note>Bila belum ada template aktif untuk jenis ini, template baru langsung aktif dengan tata letak bawaan. Bila sudah ada, template baru dibuat nonaktif. Sertifikat yang sudah terbit tidak berubah; template dipakai untuk penerbitan berikutnya.</Note>
      </div>
    </SidePanel>
  );
}

const SAMPLE: Record<CertificateFieldKey, string> = {
  title: SAMPLE_CERTIFICATE_DATA.medalLabel,
  caption: "",
  name: SAMPLE_CERTIFICATE_DATA.recipientName,
  school: SAMPLE_CERTIFICATE_DATA.schoolName,
  subject: SAMPLE_CERTIFICATE_DATA.subject,
  event: SAMPLE_CERTIFICATE_DATA.event,
  predikat: `${SAMPLE_CERTIFICATE_DATA.predikat} (Nilai ${SAMPLE_CERTIFICATE_DATA.nilai})`,
  number: SAMPLE_CERTIFICATE_DATA.number,
  verification: SAMPLE_CERTIFICATE_DATA.verificationCode,
  date: "15 Desember 2026",
};

const round3 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;

function LayoutEditor({ template, onClose, onSaved }: { template: Template; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [layout, setLayout] = useState<CertificateLayout>(template.layout);
  const [selected, setSelected] = useState<CertificateFieldKey>("name");
  const [busy, setBusy] = useState<"" | "save" | "preview">("");
  const [pdf, setPdf] = useState<string | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: CertificateFieldKey; pointerId: number } | null>(null);

  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf); }, [pdf]);

  const field = layout.fields[selected];
  const pageWidth = layout.orientation === "portrait" ? 595 : 842;
  const setField = (key: CertificateFieldKey, patch: Partial<CertificateField>) => setLayout((l) => ({ ...l, fields: { ...l.fields, [key]: { ...l.fields[key], ...patch } } }));

  function moveTo(e: ReactPointerEvent) {
    const box = canvas.current?.getBoundingClientRect();
    if (!drag.current || !box) return;
    setField(drag.current.key, { x: round3((e.clientX - box.left) / box.width), y: round3((e.clientY - box.top) / box.height) });
  }

  async function save() {
    setBusy("save");
    try {
      await sendJson(`${BASE}/${template.id}`, "PATCH", { layout });
      toast("Tata letak disimpan.", "success");
      await onSaved();
    } catch (err) {
      toast(errorMessage(err, "Tata letak gagal disimpan."), "danger");
    } finally {
      setBusy("");
    }
  }

  async function previewPdf() {
    setBusy("preview");
    try {
      const p = await fetchPreview(template.id, layout);
      setPdf(p.url);
    } catch (err) {
      toast(errorMessage(err, "Pratinjau gagal dibuat."), "danger");
    } finally {
      setBusy("");
    }
  }

  return (
    <SidePanel
      open
      onClose={onClose}
      wide
      title={`Tata letak: ${template.name}`}
      subtitle="Seret teks pada gambar atau atur angkanya. Tampilan di sini perkiraan; cek dengan Pratinjau PDF."
      footer={
        <>
          <AdminButton variant="ghost" onClick={() => setLayout(defaultCertificateLayout(layout.orientation))}>
            Kembalikan bawaan
          </AdminButton>
          <AdminButton icon="eye" disabled={!!busy} onClick={() => void previewPdf()}>
            {busy === "preview" ? "Membuat…" : "Pratinjau PDF"}
          </AdminButton>
          <AdminButton variant="primary" icon="check" disabled={!!busy} onClick={() => void save()}>
            {busy === "save" ? "Menyimpan…" : "Simpan"}
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {template.certificateCount > 0 && (
          <Note tone="warning">Template ini dipakai {template.certificateCount} sertifikat. Perubahan tata letak ikut berlaku saat sertifikat tersebut diunduh ulang.</Note>
        )}
        <div
          ref={canvas}
          className="relative w-full touch-none overflow-hidden rounded-xl border border-line-soft bg-white select-none [container-type:inline-size]"
          style={{ aspectRatio: layout.orientation === "portrait" ? "595 / 842" : "842 / 595" }}
          onPointerMove={moveTo}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- gambar privat dari API admin */}
          <img src={`${BASE}/${template.id}/background?v=${encodeURIComponent(template.updatedAt)}`} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" />
          {CERTIFICATE_FIELD_KEYS.map((key) => {
            const f = layout.fields[key];
            if (!f.show) return null;
            let text = `${f.prefix}${SAMPLE[key]}`;
            if (f.uppercase) text = text.toUpperCase();
            const shift = f.align === "center" ? "-50%" : f.align === "right" ? "-100%" : "0";
            return (
              <span
                key={key}
                role="button"
                tabIndex={0}
                aria-label={`Pilih ${CERTIFICATE_FIELD_LABELS[key].label}`}
                onPointerDown={(e) => {
                  setSelected(key);
                  drag.current = { key, pointerId: e.pointerId };
                  canvas.current?.setPointerCapture(e.pointerId);
                }}
                onKeyDown={(e) => e.key === "Enter" && setSelected(key)}
                className={cx("absolute cursor-move leading-none whitespace-nowrap", selected === key && "outline-2 outline-offset-2 outline-brand-blue outline-dashed")}
                style={{
                  left: `${f.x * 100}%`,
                  top: `${f.y * 100}%`,
                  transform: `translate(${shift}, -80%)`,
                  fontSize: `${(f.size / pageWidth) * 100}cqw`,
                  maxWidth: `${f.maxWidth * 100}%`,
                  color: f.color,
                  fontWeight: f.bold ? 700 : 400,
                  fontFamily: "Helvetica, Arial, sans-serif",
                }}
              >
                {text}
              </span>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Orientasi halaman">
            {(id) => (
              <SelectInput
                id={id}
                value={layout.orientation}
                onChange={(e) => setLayout((l) => ({ ...l, orientation: e.target.value as CertificateLayout["orientation"] }))}
                options={[
                  { value: "landscape", label: "A4 landscape" },
                  { value: "portrait", label: "A4 portrait" },
                ]}
              />
            )}
          </Field>
          <Field label="Kolom yang diatur">
            {(id) => (
              <SelectInput
                id={id}
                value={selected}
                onChange={(e) => setSelected(e.target.value as CertificateFieldKey)}
                options={CERTIFICATE_FIELD_KEYS.map((k) => ({ value: k, label: `${CERTIFICATE_FIELD_LABELS[k].label}${layout.fields[k].show ? "" : " (disembunyikan)"}` }))}
              />
            )}
          </Field>
        </div>

        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex flex-col">
              <span className="font-semibold">{CERTIFICATE_FIELD_LABELS[selected].label}</span>
              <span className="text-xs text-ink-muted">{CERTIFICATE_FIELD_LABELS[selected].hint}</span>
            </span>
            <span className="flex items-center gap-2 text-sm">
              Tampilkan <Toggle checked={field.show} onChange={(v) => setField(selected, { show: v })} label="Tampilkan kolom" />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <NumberField label="Posisi X (%)" value={field.x * 100} min={0} max={100} step={0.5} onChange={(v) => setField(selected, { x: round3(v / 100) })} />
            <NumberField label="Posisi Y (%)" value={field.y * 100} min={0} max={100} step={0.5} onChange={(v) => setField(selected, { y: round3(v / 100) })} />
            <NumberField label="Ukuran huruf (pt)" value={field.size} min={6} max={96} step={1} onChange={(v) => setField(selected, { size: v })} />
            <NumberField label="Lebar maks. (%)" value={field.maxWidth * 100} min={5} max={100} step={5} onChange={(v) => setField(selected, { maxWidth: Math.min(1, Math.max(0.05, v / 100)) })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Rata">
              {(id) => (
                <SelectInput
                  id={id}
                  value={field.align}
                  onChange={(e) => setField(selected, { align: e.target.value as CertificateField["align"] })}
                  options={[
                    { value: "left", label: "Kiri" },
                    { value: "center", label: "Tengah" },
                    { value: "right", label: "Kanan" },
                  ]}
                />
              )}
            </Field>
            <Field label="Warna">
              {(id) => (
                <span className="flex items-center gap-2">
                  <input type="color" aria-label="Pilih warna" value={field.color} onChange={(e) => setField(selected, { color: e.target.value.toUpperCase() })} className="h-12 w-12 flex-none cursor-pointer rounded-xl border-0 bg-transparent" />
                  <TextInput
                    id={id}
                    value={field.color}
                    maxLength={7}
                    onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && setField(selected, { color: e.target.value.length === 7 ? e.target.value.toUpperCase() : e.target.value })}
                  />
                </span>
              )}
            </Field>
            <div className="flex flex-col justify-end gap-2 pb-1 text-sm">
              <span className="flex items-center gap-2">
                <Toggle checked={field.bold} onChange={(v) => setField(selected, { bold: v })} label="Tebal" /> Tebal
              </span>
              <span className="flex items-center gap-2">
                <Toggle checked={field.uppercase} onChange={(v) => setField(selected, { uppercase: v })} label="Huruf kapital" /> HURUF KAPITAL
              </span>
            </div>
          </div>
          <Field label={selected === "caption" ? "Teks" : "Teks awalan"} hint={selected === "caption" ? "Teks tetap yang dicetak apa adanya." : "Dicetak sebelum isi, mis. \"Mata pelajaran: \". Kosongkan bila tidak perlu."}>
            {(id) => <TextInput id={id} value={field.prefix} maxLength={80} onChange={(e) => setField(selected, { prefix: e.target.value })} />}
          </Field>
        </Card>
        <p className="text-xs text-ink-muted">Huruf memakai Helvetica bawaan PDF; karakter non-ASCII (mis. é) dihilangkan. Teks yang lebih lebar dari &quot;Lebar maks.&quot; diperkecil otomatis.</p>

        {pdf && <iframe title="Pratinjau PDF" src={pdf} className="h-[480px] w-full rounded-2xl border border-line-soft" />}
      </div>
    </SidePanel>
  );
}

function NumberField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <TextInput
          id={id}
          type="number"
          inputMode="decimal"
          value={Math.round(value * 10) / 10}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
          }}
        />
      )}
    </Field>
  );
}

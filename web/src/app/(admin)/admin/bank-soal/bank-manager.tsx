"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AdminButton,
  AdminStat,
  ConfirmDialog,
  DataTable,
  Field,
  SelectInput,
  SidePanel,
  StatusPill,
  TextArea,
  Toggle,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { useSessionUser } from "@/components/layout/session-user";
import { Icon } from "@/components/ui/icon";
import { Note, ProgressBar, cx } from "@/components/ui/primitives";
import { csvToQuestions, questionCsvTemplate, type CsvQuestionRow, type CsvRowError } from "@/lib/question-csv";
import { QUESTION_MEDIA_MAX_BYTES, QUESTION_MEDIA_MAX_STEM, QUESTION_MEDIA_TYPES, adminQuestionMediaUrl } from "@/lib/question-media";
import { readJson } from "@/lib/read-json";
import {
  DIFFICULTIES,
  DIFF_LABEL,
  DIFF_POINTS,
  DIFF_RANGE,
  DIFF_TONE,
  FIXED_PACKAGE_MAX_POINTS,
  FIXED_PACKAGE_TOTAL_QUESTIONS,
  STATUS_ACTION,
  STATUS_NEXT,
  difficultyOptionLabel,
  errorText,
  summarizeBankPackageQuota,
  type ApiError,
  type Difficulty,
  type LevelMeta,
  type QuestionDto,
  type QuestionStatus,
} from "./question-types";
import { QUESTION_BANK_LIST_LIMIT, QUESTION_BULK_STATUS_BATCH } from "@/lib/question-package";

const LABELS = ["A", "B", "C", "D", "E"] as const;

export function DifficultyBadge({ d, showPoints = false }: { d: Difficulty; showPoints?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", DIFF_TONE[d])}>
      {DIFF_LABEL[d]}
      {showPoints && <span className="opacity-80">({DIFF_POINTS[d]} Poin)</span>}
    </span>
  );
}

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await readJson<T & ApiError>(response);
  if (!response.ok) throw new Error(errorText(json, "Permintaan gagal."));
  return json;
}

function download(filename: string, text: string) {
  const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

type Draft = {
  levelId: string;
  subjectId: string;
  difficulty: Difficulty;
  content: string;
  explanation: string;
  options: string[];
  correct: number;
  /** Kunci gambar batang soal (maks. 3) dan satu gambar per opsi. */
  media: string[];
  optionMedia: (string | null)[];
};
const emptyDraft = (levelId = "", subjectId = ""): Draft => ({
  levelId,
  subjectId,
  difficulty: "EASY",
  content: "",
  explanation: "",
  options: ["", "", "", "", ""],
  correct: 0,
  media: [],
  optionMedia: [null, null, null, null, null],
});
const draftOf = (q: QuestionDto, activeLevels: LevelMeta[]): Draft => {
  const level = activeLevels.find((l) => l.id === q.levelId);
  const subjectActive = level?.subjects.some((s) => s.id === q.subjectId) ?? false;
  return {
    levelId: level ? level.id : "",
    subjectId: subjectActive ? q.subjectId : "",
    difficulty: q.difficulty,
    content: q.content,
    explanation: q.explanation ?? "",
    options: LABELS.map((l) => q.options.find((o) => o.label === l)?.content ?? ""),
    correct: Math.max(0, LABELS.findIndex((l) => q.options.find((o) => o.label === l)?.isCorrect)),
    media: q.mediaFileKeys ?? [],
    optionMedia: LABELS.map((l) => q.options.find((o) => o.label === l)?.mediaFileKey ?? null),
  };
};
const draftMediaKeys = (d: Draft) => [...d.media, ...d.optionMedia.filter((k): k is string => Boolean(k))];
const savedMediaKeys = (q: QuestionDto | null) => (q ? [...(q.mediaFileKeys ?? []), ...q.options.flatMap((o) => (o.mediaFileKey ? [o.mediaFileKey] : []))] : []);

/** Gambar yang diunggah tapi belum tersimpan ke soal: hapus berkasnya (server menolak bila masih dipakai). */
function discardUpload(key: string) {
  void fetch(`/api/admin/questions/media?key=${encodeURIComponent(key)}`, { method: "DELETE" }).catch(() => undefined);
}

function MediaThumb({ mediaKey, alt, onRemove, disabled }: { mediaKey: string; alt: string; onRemove?: () => void; disabled?: boolean }) {
  return (
    <span className="relative inline-flex">
      <a href={adminQuestionMediaUrl(mediaKey)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-canvas">
        {/* eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route admin */}
        <img src={adminQuestionMediaUrl(mediaKey)} alt={alt} className="h-20 w-28 object-contain" />
      </a>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          aria-label={`Hapus ${alt.toLowerCase()}`}
          className="absolute -top-2 -right-2 flex size-7 items-center justify-center rounded-full bg-danger text-white shadow disabled:opacity-50"
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </span>
  );
}

function ImagePickButton({ label, onPick, disabled }: { label: string; onPick: (file: File) => void; disabled?: boolean }) {
  return (
    <label
      className={cx(
        "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-canvas has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-blue",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <Icon name="image" size={18} />
      {label}
      <input
        type="file"
        accept={QUESTION_MEDIA_TYPES.join(",")}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </label>
  );
}

type ImportResult = { subject: string; total: number; valid: number; imported: number; byDifficulty: Record<Difficulty, number>; errors: CsvRowError[] };

export function BankManager({
  initialMeta,
  initialList,
}: {
  initialMeta?: { levels: LevelMeta[] };
  initialList?: { rows: QuestionDto[]; truncated: boolean };
} = {}) {
  const toast = useToast();
  const me = useSessionUser();
  const [levels, setLevels] = useState<LevelMeta[]>(() => initialMeta?.levels ?? []);
  const [levelId, setLevelId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [rows, setRows] = useState<QuestionDto[]>(() => initialList?.rows ?? []);
  const [truncated, setTruncated] = useState(() => initialList?.truncated ?? false);
  const [loading, setLoading] = useState(() => !initialList);
  const [loadError, setLoadError] = useState("");
  const skipInitialListFetch = useRef(Boolean(initialList));

  const [editing, setEditing] = useState<QuestionDto | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"stem" | number | null>(null);
  const [annulOpen, setAnnulOpen] = useState(false);
  const [annulReason, setAnnulReason] = useState("");

  const [importOpen, setImportOpen] = useState(false);
  const [importLevelId, setImportLevelId] = useState("");
  const [importSubject, setImportSubject] = useState("");
  const [importStatus, setImportStatus] = useState<"DRAFT" | "REVIEW" | "APPROVED">("DRAFT");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<{ rows: CsvQuestionRow[]; errors: CsvRowError[] } | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  const [bulk, setBulk] = useState<{ ids: string[]; status: QuestionStatus; clear: () => void } | null>(null);

  // Hanya jenjang dan mata pelajaran aktif yang boleh tampil di dropdown dan pilihan baru.
  const activeLevels = useMemo(
    () => levels.filter((l) => l.isActive).map((l) => ({ ...l, subjects: l.subjects.filter((s) => s.isActive) })),
    [levels],
  );
  const allSubjects = useMemo(
    () => activeLevels.flatMap((l) => l.subjects.map((s) => ({ ...s, levelId: l.id, levelName: l.name }))),
    [activeLevels],
  );
  const subjectsOfLevel = useMemo(
    () => activeLevels.find((l) => l.id === levelId)?.subjects ?? [],
    [activeLevels, levelId],
  );
  const selectedSubject = useMemo(() => allSubjects.find((s) => s.id === subjectId), [allSubjects, subjectId]);
  const draftSubjects = useMemo(
    () => activeLevels.find((l) => l.id === draft.levelId)?.subjects ?? [],
    [activeLevels, draft.levelId],
  );
  const importSubjects = useMemo(
    () => activeLevels.find((l) => l.id === importLevelId)?.subjects ?? [],
    [activeLevels, importLevelId],
  );

  const loadMeta = useCallback(async () => {
    try {
      const body = await send<{ levels: LevelMeta[] }>("/api/admin/questions/meta", "GET");
      setLevels(body.levels);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Data jenjang gagal dimuat.");
    }
  }, []);

  const loadRows = useCallback(async () => {
    const params = new URLSearchParams();
    if (subjectId) params.set("subjectId", subjectId);
    else if (levelId) params.set("levelId", levelId);
    if (showArchived) params.set("archived", "1");
    try {
      const body = await send<{ rows: QuestionDto[]; truncated: boolean }>(`/api/admin/questions?${params}`, "GET");
      setRows(body.rows);
      setTruncated(body.truncated);
      setLoadError("");
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Daftar soal gagal dimuat.");
    } finally {
      setLoading(false);
    }
  }, [levelId, subjectId, showArchived]);

  useEffect(() => {
    if (initialMeta) return;
    const t = window.setTimeout(() => void loadMeta(), 0);
    return () => window.clearTimeout(t);
  }, [initialMeta, loadMeta]);
  useEffect(() => {
    if (skipInitialListFetch.current) {
      skipInitialListFetch.current = false;
      return;
    }
    const t = window.setTimeout(() => void loadRows(), 0);
    return () => window.clearTimeout(t);
  }, [loadRows]);

  const refresh = async () => {
    await Promise.all([loadMeta(), loadRows()]);
  };

  // Ringkasan: mapel aktif terpilih, jenjang terpilih, atau semua mapel aktif.
  const scope = selectedSubject ? [selectedSubject] : levelId ? subjectsOfLevel : allSubjects;
  const sum = (s: QuestionStatus) => scope.reduce((t, x) => t + x.counts[s], 0);

  function openNew() {
    const validLevel = activeLevels.some((l) => l.id === levelId) ? levelId : "";
    const validSubj = activeLevels.find((l) => l.id === validLevel)?.subjects.some((s) => s.id === subjectId) ? subjectId : "";
    setDraft(emptyDraft(validLevel, validSubj));
    setEditing("new");
  }
  function openEdit(q: QuestionDto) {
    setDraft(draftOf(q, activeLevels));
    setEditing(q);
  }

  const editingQ = editing && editing !== "new" ? editing : null;
  const lockedUse = editingQ?.packages.filter((p) => p.locked) ?? [];
  const editingSubjectInactive = Boolean(editingQ && !allSubjects.some((s) => s.id === editingQ.subjectId));
  const draftSubjectValid = Boolean(draft.levelId && draft.subjectId && draftSubjects.some((s) => s.id === draft.subjectId));
  const filledOptions = draft.options.map((o) => o.trim()).filter(Boolean).length;
  const optionGap = draft.options.some((o, i) => !o.trim() && draft.options.slice(i + 1).some((x) => x.trim()));
  const imageWithoutText = draft.optionMedia.some((k, i) => k && !draft.options[i].trim());
  const draftValid =
    draftSubjectValid &&
    draft.content.trim().length >= 5 &&
    filledOptions >= 4 &&
    !optionGap &&
    !imageWithoutText &&
    Boolean(draft.options[draft.correct]?.trim());

  /** Tutup editor; gambar yang diunggah tapi belum disimpan dibersihkan. */
  function closeEditor() {
    const saved = new Set(savedMediaKeys(editingQ));
    for (const key of draftMediaKeys(draft)) if (!saved.has(key)) discardUpload(key);
    setEditing(null);
  }

  async function uploadImage(target: "stem" | number, file: File) {
    if (!(QUESTION_MEDIA_TYPES as readonly string[]).includes(file.type)) {
      toast("Format gambar harus PNG, JPG, atau WebP.", "danger");
      return;
    }
    if (file.size > QUESTION_MEDIA_MAX_BYTES) {
      toast("Ukuran gambar maksimal 2 MB.", "danger");
      return;
    }
    setUploading(target);
    try {
      const form = new FormData();
      form.set("file", file);
      if (editingQ) form.set("questionId", editingQ.id);
      const res = await fetch("/api/admin/questions/media", { method: "POST", body: form });
      const body = await readJson<{ key: string } & ApiError>(res);
      if (!res.ok) throw new Error(errorText(body, "Gambar gagal diunggah."));
      setDraft((d) =>
        target === "stem"
          ? { ...d, media: [...d.media, body.key].slice(0, QUESTION_MEDIA_MAX_STEM) }
          : { ...d, optionMedia: d.optionMedia.map((k, j) => (j === target ? body.key : k)) },
      );
      // Gambar opsi yang diganti: buang berkas lama bila belum tersimpan.
      if (target !== "stem") {
        const old = draft.optionMedia[target];
        if (old && !savedMediaKeys(editingQ).includes(old)) discardUpload(old);
      }
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Gambar gagal diunggah.", "danger");
    } finally {
      setUploading(null);
    }
  }

  function removeImage(target: "stem" | number, key: string) {
    setDraft((d) =>
      target === "stem" ? { ...d, media: d.media.filter((k) => k !== key) } : { ...d, optionMedia: d.optionMedia.map((k, j) => (j === target ? null : k)) },
    );
    // Gambar yang sudah tersimpan di soal baru dibersihkan server setelah perubahan disimpan.
    if (!savedMediaKeys(editingQ).includes(key)) discardUpload(key);
  }

  async function saveDraft() {
    if (!draftValid || saving || uploading !== null) return;
    setSaving(true);
    const payload = {
      levelId: draft.levelId,
      subjectId: draft.subjectId,
      difficulty: draft.difficulty,
      content: draft.content.trim(),
      explanation: draft.explanation.trim() || undefined,
      mediaFileKeys: draft.media,
      options: LABELS.flatMap((label, i) =>
        draft.options[i].trim() ? [{ label, content: draft.options[i].trim(), isCorrect: i === draft.correct, mediaFileKey: draft.optionMedia[i] ?? null }] : [],
      ),
    };
    try {
      const saved = editingQ
        ? await send<QuestionDto>(`/api/admin/questions/${editingQ.id}`, "PUT", payload)
        : await send<QuestionDto>("/api/admin/questions", "POST", payload);
      toast(editingQ ? (saved.id !== editingQ.id ? "Soal dipakai paket terkunci: versi baru dibuat." : "Perubahan soal tersimpan.") : "Soal baru tersimpan sebagai draf.");
      setEditing(saved);
      setDraft(draftOf(saved, activeLevels));
      await refresh();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Soal gagal disimpan.", "danger");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(q: QuestionDto, status: QuestionStatus) {
    setSaving(true);
    try {
      const saved = await send<QuestionDto>(`/api/admin/questions/${q.id}/status`, "POST", { status });
      toast(`Status soal: ${STATUS_ACTION[status].toLowerCase()} berhasil.`);
      setEditing(saved);
      await refresh();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Status gagal diubah.", "danger");
    } finally {
      setSaving(false);
    }
  }

  async function annul() {
    if (!editingQ) return;
    setSaving(true);
    try {
      const saved = await send<QuestionDto>(`/api/admin/questions/${editingQ.id}/annul`, "POST", { reason: annulReason.trim() });
      toast("Soal dianulir.");
      setEditing(saved);
      setAnnulOpen(false);
      setAnnulReason("");
      await refresh();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Soal gagal dianulir.", "danger");
    } finally {
      setSaving(false);
    }
  }

  async function runBulk(ids: string[], status: QuestionStatus, clear: () => void) {
    // Dikirim bertahap agar ribuan soal tidak diproses dalam satu transaksi panjang.
    let changed = 0;
    const skipped: { reason: string }[] = [];
    try {
      for (let i = 0; i < ids.length; i += QUESTION_BULK_STATUS_BATCH) {
        const batch = ids.slice(i, i + QUESTION_BULK_STATUS_BATCH);
        const res = await send<{ changed: number; skipped: { reason: string }[] }>("/api/admin/questions/bulk-status", "POST", { ids: batch, status });
        changed += res.changed;
        skipped.push(...res.skipped);
      }
      toast(`${changed} soal diperbarui${skipped.length ? `, ${skipped.length} dilewati (${skipped[0].reason})` : ""}.`);
      clear();
    } catch (cause) {
      const done = changed ? ` ${changed} soal sudah diperbarui sebelum terhenti.` : "";
      toast(`${cause instanceof Error ? cause.message : "Status gagal diubah."}${done}`, "danger");
    }
    await refresh();
  }

  function openImport() {
    const validLevel = activeLevels.some((l) => l.id === levelId) ? levelId : "";
    const validSubj = activeLevels.find((l) => l.id === validLevel)?.subjects.some((s) => s.id === subjectId) ? subjectId : "";
    setImportLevelId(validLevel);
    setImportSubject(validSubj);
    setParsed(null);
    setFileName("");
    setImportResult(null);
    setImportOpen(true);
  }

  async function onFile(file: File | undefined) {
    setImportResult(null);
    if (!file) return;
    setFileName(file.name);
    if (file.size > 5 * 1024 * 1024) {
      setParsed({ rows: [], errors: [{ line: 1, message: "Berkas lebih dari 5 MB." }] });
      return;
    }
    setParsed(csvToQuestions(await file.text()));
  }

  async function runImport(dryRun: boolean) {
    if (!parsed?.rows.length || !importLevelId || !importSubject) return;
    setImportBusy(true);
    try {
      const res = await send<ImportResult>("/api/admin/questions/import", "POST", { levelId: importLevelId, subjectId: importSubject, status: importStatus, dryRun, rows: parsed.rows });
      setImportResult(res);
      if (!dryRun) {
        toast(`${res.imported} soal berhasil diimpor${res.errors.length ? `, ${res.errors.length} baris dilewati` : ""}.`);
        await refresh();
      }
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Impor gagal.", "danger");
    } finally {
      setImportBusy(false);
    }
  }

  const columns: Column<QuestionDto>[] = [
    {
      key: "content",
      header: "Soal",
      render: (q) => (
        <span className="flex max-w-[520px] flex-col gap-0.5">
          <span className="line-clamp-2 text-sm">{q.content}</span>
          <span className="text-xs text-ink-muted">
            {savedMediaKeys(q).length > 0 && (
              <span className="mr-1 inline-flex items-center gap-0.5 align-middle font-semibold text-brand-blue-deep" title={`${savedMediaKeys(q).length} gambar`}>
                <Icon name="image" size={13} />
                <span className="sr-only">Bergambar:</span>
                {savedMediaKeys(q).length} ·
              </span>
            )}
            {q.subjectName} · {q.levelName}
            {q.version > 1 && ` · versi ${q.version}`}
            {q.isAnnulled && <span className="font-semibold text-danger"> · Dianulir</span>}
          </span>
        </span>
      ),
    },
    { key: "difficulty", header: "Tingkat & Bobot", sortable: true, sortValue: (q) => DIFFICULTIES.indexOf(q.difficulty), value: (q) => difficultyOptionLabel(q.difficulty), render: (q) => <DifficultyBadge d={q.difficulty} showPoints /> },
    { key: "status", header: "Status", sortable: true, render: (q) => <StatusPill status={q.status} /> },
    {
      key: "key",
      header: "Kunci",
      align: "center",
      secondary: true,
      value: (q) => q.options.find((o) => o.isCorrect)?.label ?? "",
      render: (q) => <span className="font-semibold">{q.options.find((o) => o.isCorrect)?.label ?? "–"}</span>,
    },
    {
      key: "packages",
      header: "Dipakai",
      secondary: true,
      value: (q) => q.packages.length,
      render: (q) =>
        q.packages.length ? (
          <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
            {q.packages.some((p) => p.locked) && <Icon name="lock" size={13} />}
            {q.packages.length} paket
          </span>
        ) : (
          <span className="text-xs text-ink-muted">–</span>
        ),
    },
    { key: "updatedAt", header: "Diperbarui", sortable: true, secondary: true, render: (q) => <span className="whitespace-nowrap text-ink-muted">{fmtDate(q.updatedAt, true)}</span> },
  ];

  return (
    <>
      <PageHeader title="Bank Soal" subtitle="Tulis, impor, tinjau, dan setujui soal per mapel-jenjang. Hanya soal Disetujui yang bisa masuk paket." showBack={false}>
        <AdminButton icon="download" onClick={() => download("template-impor-soal.csv", questionCsvTemplate())}>
          Template CSV
        </AdminButton>
        <AdminButton icon="layers" onClick={openImport}>
          Impor CSV
        </AdminButton>
        <AdminButton variant="primary" icon="plus" onClick={openNew}>
          Soal baru
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan bank soal" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Disetujui" value={sum("APPROVED").toLocaleString("id-ID")} hint="Siap masuk paket" icon="check" tone="green" />
        <AdminStat label="Ditinjau" value={sum("REVIEW").toLocaleString("id-ID")} hint="Menunggu persetujuan" icon="clock" tone="amber" />
        <AdminStat label="Draf" value={sum("DRAFT").toLocaleString("id-ID")} hint="Belum diajukan" icon="edit" tone="blue" />
        <AdminStat
          label="Cakupan"
          value={selectedSubject ? selectedSubject.name : levelId ? (levels.find((l) => l.id === levelId)?.name ?? "") : "Semua mapel"}
          hint={`${scope.length} mapel-jenjang`}
          icon="book"
          tone="navy"
        />
      </section>

      <section aria-label="Filter" className="flex flex-wrap items-end gap-3 rounded-[24px] bg-surface p-4">
        <div className="w-full sm:w-56">
          <Field label="Jenjang">
            {(id) => (
              <SelectInput
                id={id}
                value={levelId}
                onChange={(e) => {
                  const nextLevel = e.target.value;
                  const nextSubjects = activeLevels.find((l) => l.id === nextLevel)?.subjects ?? [];
                  setLevelId(nextLevel);
                  setSubjectId((cur) => (nextSubjects.some((s) => s.id === cur) ? cur : ""));
                }}
                options={[{ value: "", label: "Semua jenjang" }, ...activeLevels.map((l) => ({ value: l.id, label: l.name }))]}
              />
            )}
          </Field>
        </div>
        <div className="w-full sm:w-64">
          <Field label="Mapel">
            {(id) => (
              <SelectInput
                id={id}
                value={subjectId}
                disabled={!levelId}
                onChange={(e) => setSubjectId(e.target.value)}
                options={[
                  { value: "", label: levelId ? "Semua mapel aktif" : "Pilih jenjang dulu" },
                  ...subjectsOfLevel.map((s) => ({ value: s.id, label: `${s.name} · ${s.counts.APPROVED} disetujui` })),
                ]}
              />
            )}
          </Field>
        </div>
        <label className="flex min-h-12 items-center gap-3 text-sm">
          <Toggle checked={showArchived} onChange={setShowArchived} label="Tampilkan soal arsip" />
          Tampilkan arsip
        </label>
        <Link href="/admin/soal" className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-canvas">
          <Icon name="layers" size={18} />
          Susun paket soal
        </Link>
      </section>

      {selectedSubject && (() => {
        const quota = selectedSubject.quota ?? summarizeBankPackageQuota(selectedSubject.approved);
        return (
          <section aria-label="Kesiapan paket 30 soal" className="flex flex-col gap-4 rounded-[24px] bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold">
                  Pembagian Paket {FIXED_PACKAGE_TOTAL_QUESTIONS} Soal · {selectedSubject.name} ({selectedSubject.levelName})
                </h2>
                <p className="text-xs text-ink-muted">
                  Komposisi dan nomor paket tetap (total maksimal {FIXED_PACKAGE_MAX_POINTS} poin). Setiap soal disetujui dihitung satu kali.
                </p>
              </div>
              <span className={cx("inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold", quota.isComplete ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
                {quota.isComplete ? "Kuota 30 soal terpenuhi · siap dipublikasikan di Kelola Soal" : `Kurang ${quota.totalShortage} soal · belum dapat dipublikasikan`}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {quota.bands.map((band) => {
                const ok = band.shortage === 0;
                return (
                  <div key={band.difficulty} className="flex flex-col gap-2 rounded-2xl bg-canvas p-4">
                    <div className="flex items-center justify-between gap-2">
                      <DifficultyBadge d={band.difficulty} showPoints />
                      <span className={cx("tabular text-sm font-semibold", ok ? "text-success" : "text-danger")}>
                        {band.fulfilled}/{band.required}
                      </span>
                    </div>
                    <ProgressBar
                      value={band.fulfilled}
                      max={band.required}
                      label={`${band.label}: ${band.fulfilled}/${band.required}`}
                      barClassName={ok ? "bg-success" : "bg-warning"}
                    />
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>No. {band.numberFrom}–{band.numberTo}</span>
                      <span className="tabular">
                        {ok
                          ? `Terpenuhi${band.available > band.required ? ` (${band.available} tersedia)` : ""}`
                          : `Kurang ${band.shortage} soal`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 border-t border-line-soft pt-3 text-xs text-ink-muted">
              <span>
                Total soal paket: <strong className="tabular text-ink">{quota.totalFulfilled}/{quota.totalRequired}</strong> ({quota.totalApproved} disetujui di bank)
              </span>
              <span>
                Total poin maksimal: <strong className="tabular text-ink">{quota.currentMaxPoints}/{quota.maxPoints} poin</strong>
              </span>
              <span>
                Kekurangan soal: <strong className={cx("tabular", quota.totalShortage === 0 ? "text-success" : "text-danger")}>{quota.totalShortage} soal</strong>
              </span>
            </div>
          </section>
        );
      })()}

      {loadError && <Note tone="warning">{loadError}</Note>}
      {truncated && <Note tone="warning">Hanya {QUESTION_BANK_LIST_LIMIT.toLocaleString("id-ID")} soal terbaru yang ditampilkan. Pilih jenjang/mapel untuk mempersempit.</Note>}

      {loading ? (
        <div className="rounded-[24px] bg-surface p-10 text-center text-sm text-ink-muted">Memuat soal…</div>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getKey={(q) => q.id}
          searchText={(q) => `${q.content} ${q.options.map((o) => o.content).join(" ")} ${q.subjectName}`}
          searchPlaceholder="Cari isi soal atau opsi…"
          pageSize={20}
          filters={[
            { key: "status", label: "Status", get: (q) => q.status, options: (["DRAFT", "REVIEW", "APPROVED", "ARCHIVED"] as const).map((s) => ({ value: s, label: { DRAFT: "Draf", REVIEW: "Ditinjau", APPROVED: "Disetujui", ARCHIVED: "Diarsipkan" }[s] })) },
            { key: "difficulty", label: "Tingkat", get: (q) => q.difficulty, options: DIFFICULTIES.map((d) => ({ value: d, label: DIFF_LABEL[d] })) },
          ]}
          emptyText={rows.length ? "Tidak ada soal sesuai filter" : "Belum ada soal. Buat soal baru atau impor dari CSV."}
          onRowClick={openEdit}
          exportName="bank-soal"
          selectable
          bulkActions={(selected, clear) => (
            <>
              {(["REVIEW", "APPROVED", "DRAFT", "ARCHIVED"] as const).map((s) => (
                <AdminButton key={s} variant={s === "APPROVED" ? "primary" : "secondary"} onClick={() => setBulk({ ids: selected.map((q) => q.id), status: s, clear })}>
                  {STATUS_ACTION[s]}
                </AdminButton>
              ))}
            </>
          )}
        />
      )}

      {/* ---------- Editor soal ---------- */}
      <SidePanel
        open={editing !== null}
        onClose={closeEditor}
        wide
        title={editingQ ? "Ubah soal" : "Soal baru"}
        subtitle={editingQ ? `${editingQ.subjectName} · ${editingQ.levelName} · versi ${editingQ.version}` : "Pilihan ganda, satu jawaban benar. Tersimpan sebagai Draf."}
        footer={
          <>
            {editingQ &&
              !editingQ.isAnnulled &&
              STATUS_NEXT[editingQ.status].map((s) => (
                <AdminButton key={s} disabled={saving} onClick={() => void changeStatus(editingQ, s)} variant={s === "APPROVED" ? "lime" : "secondary"}>
                  {STATUS_ACTION[s]}
                </AdminButton>
              ))}
            {editingQ && me.role === "SUPER_ADMIN" && !editingQ.isAnnulled && (
              <AdminButton variant="danger" disabled={saving} onClick={() => setAnnulOpen(true)}>
                Anulir
              </AdminButton>
            )}
            <AdminButton variant="primary" icon="check" disabled={!draftValid || saving || uploading !== null} onClick={() => void saveDraft()}>
              {saving ? "Menyimpan…" : "Simpan"}
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {editingQ && (
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={editingQ.status} />
              <DifficultyBadge d={editingQ.difficulty} />
              {editingQ.packages.map((p) => (
                <span key={p.competitionSubjectId} className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1 text-xs">
                  {p.locked && <Icon name="lock" size={12} />}
                  {p.eventName} · no. {p.number}
                </span>
              ))}
            </div>
          )}
          {editingQ?.isAnnulled && <Note tone="warning">Soal dianulir: {editingQ.annulledReason}</Note>}
          {editingSubjectInactive && editingQ && (
            <Note tone="warning">
              Mata pelajaran sebelumnya ({editingQ.subjectName} · {editingQ.levelName}) berstatus nonaktif. Pilih jenjang dan mata pelajaran aktif sebelum menyimpan.
            </Note>
          )}
          {editingQ?.status === "APPROVED" && !lockedUse.length && <Note>Menyimpan perubahan mengembalikan soal ke status Ditinjau.</Note>}
          {lockedUse.length > 0 && <Note tone="warning">Soal ini ada di paket terkunci. Menyimpan perubahan membuat versi baru; paket terkunci tetap memakai versi lama.</Note>}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Jenjang">
              {(id) => (
                <SelectInput
                  id={id}
                  value={draft.levelId}
                  onChange={(e) => {
                    const nextLevelId = e.target.value;
                    const nextSubjects = activeLevels.find((l) => l.id === nextLevelId)?.subjects ?? [];
                    const keepSubject = nextSubjects.some((s) => s.id === draft.subjectId);
                    setDraft({ ...draft, levelId: nextLevelId, subjectId: keepSubject ? draft.subjectId : "" });
                  }}
                  options={[{ value: "", label: "Pilih jenjang" }, ...activeLevels.map((l) => ({ value: l.id, label: l.name }))]}
                />
              )}
            </Field>
            <Field label="Mata Pelajaran" hint={draft.levelId ? "Hanya menampilkan mata pelajaran aktif." : "Pilih jenjang terlebih dahulu."}>
              {(id) => (
                <SelectInput
                  id={id}
                  value={draft.subjectId}
                  disabled={!draft.levelId}
                  onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}
                  options={[
                    { value: "", label: draft.levelId ? "Pilih mata pelajaran" : "Pilih jenjang dulu" },
                    ...draftSubjects.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              )}
            </Field>
          </div>
          <Field label="Tingkat kesulitan" hint={`Bobot otomatis sistem: ${DIFF_POINTS[draft.difficulty]} poin · Nomor paket ${DIFF_RANGE[draft.difficulty]}`}>
            {(id) => (
              <SelectInput
                id={id}
                value={draft.difficulty}
                onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as Difficulty })}
                options={DIFFICULTIES.map((d) => ({ value: d, label: difficultyOptionLabel(d) }))}
              />
            )}
          </Field>
          <Field label="Isi soal" hint="Minimal 5 karakter. Baris baru dipertahankan.">
            {(id) => <TextArea id={id} rows={5} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} placeholder="Tulis pertanyaan…" />}
          </Field>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium">
                Gambar soal ({draft.media.length}/{QUESTION_MEDIA_MAX_STEM})
              </span>
              <ImagePickButton
                label={uploading === "stem" ? "Mengunggah…" : "Tambah gambar"}
                disabled={uploading !== null || saving || draft.media.length >= QUESTION_MEDIA_MAX_STEM}
                onPick={(file) => void uploadImage("stem", file)}
              />
            </div>
            {draft.media.length > 0 ? (
              <div className="flex flex-wrap gap-3">
                {draft.media.map((key, i) => (
                  <MediaThumb key={key} mediaKey={key} alt={`Gambar soal ${i + 1}`} disabled={saving} onRemove={() => removeImage("stem", key)} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Opsional. PNG, JPG, atau WebP, maksimal 2 MB per gambar. Ditampilkan di bawah teks soal.</p>
            )}
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[13px] font-medium">Opsi jawaban (A–D wajib, E opsional) · pilih kunci</legend>
            {LABELS.map((label, i) => (
              <div key={label} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <label className={cx("flex size-11 flex-none cursor-pointer items-center justify-center rounded-full text-sm font-semibold", draft.correct === i ? "bg-success text-white" : "bg-canvas text-ink-muted")}>
                    <input type="radio" name="correct" className="sr-only" checked={draft.correct === i} onChange={() => setDraft({ ...draft, correct: i })} aria-label={`Kunci ${label}`} />
                    {label}
                  </label>
                  <input
                    value={draft.options[i]}
                    onChange={(e) => setDraft({ ...draft, options: draft.options.map((o, j) => (j === i ? e.target.value : o)) })}
                    placeholder={i < 4 ? `Opsi ${label}` : "Opsi E (opsional)"}
                    aria-label={`Opsi ${label}`}
                    className="h-11 w-full rounded-2xl border border-transparent bg-canvas px-4 text-sm text-ink outline-none focus:border-brand-blue focus:bg-surface"
                  />
                  {!draft.optionMedia[i] && (
                    <label
                      title={`Tambah gambar opsi ${label}`}
                      className={cx(
                        "flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-ink-muted hover:bg-canvas has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-blue",
                        (uploading !== null || saving) && "pointer-events-none opacity-50",
                      )}
                    >
                      <Icon name={uploading === i ? "clock" : "image"} size={18} />
                      <input
                        type="file"
                        accept={QUESTION_MEDIA_TYPES.join(",")}
                        className="sr-only"
                        aria-label={`Tambah gambar opsi ${label}`}
                        disabled={uploading !== null || saving}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void uploadImage(i, file);
                        }}
                      />
                    </label>
                  )}
                </div>
                {draft.optionMedia[i] && (
                  <div className="pl-[52px]">
                    <MediaThumb mediaKey={draft.optionMedia[i]!} alt={`Gambar opsi ${label}`} disabled={saving} onRemove={() => removeImage(i, draft.optionMedia[i]!)} />
                  </div>
                )}
              </div>
            ))}
            {optionGap && <span className="text-xs text-danger">Isi opsi berurutan tanpa celah.</span>}
            {imageWithoutText && <span className="text-xs text-danger">Opsi bergambar tetap perlu teks singkat (mis. &quot;Gambar 1&quot;).</span>}
            {!draft.options[draft.correct]?.trim() && <span className="text-xs text-danger">Kunci menunjuk opsi yang masih kosong.</span>}
          </fieldset>

          <Field label="Pembahasan (opsional)">
            {(id) => <TextArea id={id} rows={3} value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />}
          </Field>
          {editingQ && <p className="text-xs text-ink-muted">Dibuat {fmtDate(editingQ.createdAt, true)} · diperbarui {fmtDate(editingQ.updatedAt, true)}</p>}
        </div>
      </SidePanel>

      {/* ---------- Anulir ---------- */}
      <SidePanel
        open={annulOpen}
        onClose={() => setAnnulOpen(false)}
        centered
        title="Anulir soal"
        subtitle="Soal bermasalah ditandai batal; penilaian ulang dilakukan di menu Penilaian."
        footer={
          <>
            <AdminButton onClick={() => setAnnulOpen(false)}>Batal</AdminButton>
            <AdminButton variant="danger" disabled={annulReason.trim().length < 10 || saving} onClick={() => void annul()}>
              Anulir soal
            </AdminButton>
          </>
        }
      >
        <Field label="Alasan (minimal 10 karakter, tercatat di audit log)">
          {(id) => <TextArea id={id} value={annulReason} onChange={(e) => setAnnulReason(e.target.value)} />}
        </Field>
      </SidePanel>

      {/* ---------- Impor CSV ---------- */}
      <SidePanel
        open={importOpen}
        onClose={() => setImportOpen(false)}
        wide
        title="Impor soal dari CSV"
        subtitle="Satu berkas untuk satu mapel-jenjang. Kolom: tingkat, soal, opsi_a–opsi_e, kunci, pembahasan."
        footer={
          <>
            <AdminButton icon="download" onClick={() => download("template-impor-soal.csv", questionCsvTemplate())}>
              Template
            </AdminButton>
            <AdminButton disabled={!parsed?.rows.length || !importLevelId || !importSubject || importBusy} onClick={() => void runImport(true)}>
              Periksa di server
            </AdminButton>
            <AdminButton
              variant="primary"
              disabled={!importResult || importResult.imported > 0 || importResult.valid === 0 || !importLevelId || !importSubject || importBusy}
              onClick={() => void runImport(false)}
            >
              {importBusy ? "Memproses…" : importResult && importResult.imported === 0 ? `Impor ${importResult.valid} soal` : "Impor"}
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Jenjang tujuan">
              {(id) => (
                <SelectInput
                  id={id}
                  value={importLevelId}
                  onChange={(e) => {
                    const nextLevelId = e.target.value;
                    const nextSubjects = activeLevels.find((l) => l.id === nextLevelId)?.subjects ?? [];
                    setImportLevelId(nextLevelId);
                    setImportSubject((cur) => (nextSubjects.some((s) => s.id === cur) ? cur : ""));
                    setImportResult(null);
                  }}
                  options={[{ value: "", label: "Pilih jenjang" }, ...activeLevels.map((l) => ({ value: l.id, label: l.name }))]}
                />
              )}
            </Field>
            <Field label="Mata pelajaran tujuan">
              {(id) => (
                <SelectInput
                  id={id}
                  value={importSubject}
                  disabled={!importLevelId}
                  onChange={(e) => {
                    setImportSubject(e.target.value);
                    setImportResult(null);
                  }}
                  options={[
                    { value: "", label: importLevelId ? "Pilih mata pelajaran" : "Pilih jenjang dulu" },
                    ...importSubjects.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              )}
            </Field>
            <Field label="Status awal" hint="Disetujui hanya bila soal sudah ditelaah di luar sistem.">
              {(id) => (
                <SelectInput
                  id={id}
                  value={importStatus}
                  onChange={(e) => {
                    setImportStatus(e.target.value as typeof importStatus);
                    setImportResult(null);
                  }}
                  options={[
                    { value: "DRAFT", label: "Draf" },
                    { value: "REVIEW", label: "Ditinjau" },
                    { value: "APPROVED", label: "Disetujui" },
                  ]}
                />
              )}
            </Field>
          </div>
          <Field label="Berkas CSV" hint="Pemisah koma atau titik koma (Excel). Sel berisi baris baru/koma dibungkus tanda kutip.">
            {(id) => (
              <input
                id={id}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void onFile(e.target.files?.[0])}
                className="block w-full rounded-2xl bg-canvas p-3 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-navy file:px-4 file:py-2 file:text-white"
              />
            )}
          </Field>

          {parsed && (
            <div className="rounded-2xl bg-canvas p-4 text-sm">
              <p>
                <span className="font-medium">{fileName}</span>: <span className="font-semibold text-success">{parsed.rows.length} baris terbaca</span>
                {parsed.errors.length > 0 && <span className="font-semibold text-danger"> · {parsed.errors.length} baris bermasalah</span>}
              </p>
            </div>
          )}

          {importResult && (
            <div className="flex flex-col gap-2 rounded-2xl border border-line p-4 text-sm">
              <p className="font-medium">
                {importResult.imported > 0 ? `Berhasil diimpor: ${importResult.imported} soal ke ${importResult.subject}.` : `Hasil pemeriksaan server untuk ${importResult.subject}: ${importResult.valid} dari ${importResult.total} baris siap diimpor.`}
              </p>
              <div className="flex flex-wrap gap-2">
                {DIFFICULTIES.map((d) => (
                  <span key={d} className={cx("rounded-full px-2.5 py-1 text-xs font-semibold", DIFF_TONE[d])}>
                    {DIFF_LABEL[d]}: {importResult.byDifficulty[d]}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const errs = [...(parsed?.errors ?? []), ...(importResult?.errors ?? [])].sort((a, b) => a.line - b.line);
            if (!errs.length) return null;
            return (
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold text-danger">Baris dilewati ({errs.length})</h3>
                <ul className="max-h-72 overflow-y-auto rounded-2xl bg-danger-soft/40 p-3 text-xs">
                  {errs.map((e, i) => (
                    <li key={`${e.line}-${i}`} className="py-0.5">
                      <span className="font-semibold">Baris {e.line}:</span> {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })()}
          <Note>Soal yang isinya sama persis dengan soal di mapel yang sama dianggap duplikat dan dilewati, jadi berkas yang sudah diperbaiki aman diimpor ulang.</Note>
          <Note>CSV hanya berisi teks. Gambar soal/opsi ditambahkan setelah impor: buka soal di tabel lalu pakai tombol &quot;Tambah gambar&quot;.</Note>
        </div>
      </SidePanel>

      <ConfirmDialog
        open={bulk !== null}
        onClose={() => setBulk(null)}
        title={bulk ? `${STATUS_ACTION[bulk.status]} ${bulk.ids.length} soal?` : ""}
        text={bulk?.status === "APPROVED" ? "Soal Draf akan melewati Ditinjau lalu Disetujui. Setiap perubahan tercatat di audit log." : "Soal yang tidak bisa diubah ke status ini akan dilewati."}
        confirmLabel={bulk ? STATUS_ACTION[bulk.status] : "Lanjutkan"}
        onConfirm={() => {
          if (bulk) void runBulk(bulk.ids, bulk.status, bulk.clear);
          setBulk(null);
        }}
      />
    </>
  );
}

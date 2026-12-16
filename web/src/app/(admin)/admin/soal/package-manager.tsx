"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminButton, AdminStat, ConfirmDialog, SelectInput, SidePanel, StatusPill, fmtDate, useToast } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { useSessionUser } from "@/components/layout/session-user";
import { Icon } from "@/components/ui/icon";
import { Note, ProgressBar, cx } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";
import { adminQuestionMediaUrl } from "@/lib/question-media";
import { DifficultyBadge } from "../bank-soal/bank-manager";
import {
  DIFFICULTIES,
  DIFF_LABEL,
  DIFF_NEED,
  FIXED_PACKAGE_MAX_POINTS,
  FIXED_PACKAGE_TOTAL_QUESTIONS,
  errorText,
  type ApiError,
  type Difficulty,
  type QuestionDto,
} from "../bank-soal/question-types";

type PackageStatus = "DRAFT" | "VALIDATED" | "LOCKED";
type SubjectRow = {
  id: string;
  subjectId: string;
  subjectName: string;
  levelName: string;
  levelOrder: number;
  windowStartAt: string;
  questionCount: number;
  packageStatus: PackageStatus;
  lockedAt: string | null;
  filled: number;
  pool: Record<Difficulty, number>;
};
type EventRow = { id: string; name: string; status: string; isDemo: boolean; hasScoringRules: boolean; subjects: SubjectRow[] };
type Rule = { difficulty: Difficulty; numberFrom: number; numberTo: number; points: number };
type PackageDetail = {
  id: string;
  eventName: string;
  subjectName: string;
  levelName: string;
  windowStartAt: string;
  questionCount: number;
  packageStatus: PackageStatus;
  lockedAt: string | null;
  rules: Rule[];
  entries: { number: number; questionId: string; points: number; difficulty: Difficulty }[];
  questions: QuestionDto[];
};
type Validation = { valid: boolean; problems: string[]; maxPoints: number; filled: number; required: number };

const PKG_LABEL: Record<PackageStatus, { status: string; label: string }> = {
  DRAFT: { status: "DRAFT", label: "Draf" },
  VALIDATED: { status: "APPROVED", label: "Valid, siap dikunci" },
  LOCKED: { status: "LOCKED", label: "Terkunci" },
};

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await readJson<T & ApiError>(response);
  if (!response.ok) throw new Error(errorText(json, "Permintaan gagal."));
  return json;
}

const slotsOf = (p: PackageDetail) => {
  const s: (string | null)[] = Array.from({ length: p.questionCount }, () => null);
  for (const e of p.entries) if (e.number <= p.questionCount) s[e.number - 1] = e.questionId;
  return s;
};

export function PackageManager({ initialEvents }: { initialEvents?: EventRow[] } = {}) {
  const toast = useToast();
  const me = useSessionUser();
  const canLock = me.role === "SUPER_ADMIN" || me.role === "ADMIN";
  const canUnlock = me.role === "SUPER_ADMIN";
  const [events, setEvents] = useState<EventRow[]>(() => initialEvents ?? []);
  const [eventId, setEventId] = useState(() => {
    const list = initialEvents ?? [];
    return (list.find((e) => !e.isDemo && e.subjects.length) ?? list[0])?.id ?? "";
  });
  const skipInitialFetch = useRef(Boolean(initialEvents));
  const [csId, setCsId] = useState("");
  const [pkg, setPkg] = useState<PackageDetail | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>([]);
  const [validation, setValidation] = useState<Validation | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [pickQuery, setPickQuery] = useState("");
  const [lockOpen, setLockOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

  const loadEvents = useCallback(async () => {
    try {
      const body = await send<{ events: EventRow[] }>("/api/admin/packages", "GET");
      setEvents(body.events);
      setEventId((cur) => cur || (body.events.find((e) => !e.isDemo && e.subjects.length) ?? body.events[0])?.id || "");
      setLoadError("");
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Data paket gagal dimuat.");
    }
  }, []);

  const applyPkg = (p: PackageDetail) => {
    setPkg(p);
    setSlots(slotsOf(p));
  };

  const loadPkg = useCallback(async (id: string) => {
    try {
      const p = await send<PackageDetail>(`/api/admin/packages/${id}`, "GET");
      setPkg(p);
      setSlots(slotsOf(p));
      setValidation(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Paket gagal dimuat.");
    }
  }, []);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    const t = window.setTimeout(() => void loadEvents(), 0);
    return () => window.clearTimeout(t);
  }, [loadEvents]);
  useEffect(() => {
    if (!csId) return;
    const t = window.setTimeout(() => void loadPkg(csId), 0);
    return () => window.clearTimeout(t);
  }, [csId, loadPkg]);

  const event = events.find((e) => e.id === eventId);
  const allSubjects = events.flatMap((e) => e.subjects);
  const subjects = useMemo(() => [...(event?.subjects ?? [])].sort((a, b) => a.levelOrder - b.levelOrder || a.windowStartAt.localeCompare(b.windowStartAt)), [event]);

  const qById = useMemo(() => new Map((pkg?.questions ?? []).map((q) => [q.id, q])), [pkg]);
  const locked = pkg?.packageStatus === "LOCKED";
  const savedSlots = pkg ? slotsOf(pkg) : [];
  const dirty = pkg ? slots.some((s, i) => s !== savedSlots[i]) : false;
  const ruleFor = (n: number) => pkg?.rules.find((r) => n >= r.numberFrom && n <= r.numberTo);
  const filled = slots.filter(Boolean).length;
  const maxPoints = slots.reduce((t, s, i) => t + (s ? (ruleFor(i + 1)?.points ?? 0) : 0), 0);
  const shortage = Math.max(0, FIXED_PACKAGE_TOTAL_QUESTIONS - filled);

  /** Masalah per nomor (pratinjau di klien; validasi resmi tetap di server). */
  const slotIssue = (n: number): string | null => {
    const id = slots[n - 1];
    if (!id) return null;
    const q = qById.get(id);
    const rule = ruleFor(n);
    if (!q) return "Soal tidak ditemukan";
    if (q.isAnnulled) return "Soal dianulir";
    if (q.status !== "APPROVED") return "Belum disetujui";
    if (rule && q.difficulty !== rule.difficulty) return `Tingkat ${DIFF_LABEL[q.difficulty]}, seharusnya ${DIFF_LABEL[rule.difficulty]}`;
    return null;
  };

  function autoFill() {
    if (!pkg) return;
    const used = new Set(slots.filter(Boolean) as string[]);
    const next = [...slots];
    let added = 0;
    let missing = 0;
    for (let n = 1; n <= pkg.questionCount; n++) {
      if (next[n - 1]) continue;
      const rule = ruleFor(n);
      if (!rule) continue;
      const candidates = pkg.questions.filter((q) => q.status === "APPROVED" && !q.isAnnulled && q.difficulty === rule.difficulty && !used.has(q.id));
      // Utamakan soal yang belum pernah dipakai paket lain.
      const q = candidates.find((c) => !c.packages.some((p) => p.competitionSubjectId !== pkg.id)) ?? candidates[0];
      if (!q) {
        missing++;
        continue;
      }
      next[n - 1] = q.id;
      used.add(q.id);
      added++;
    }
    setSlots(next);
    setValidation(null);
    toast(missing ? `${added} nomor terisi; ${missing} nomor kosong karena soal disetujui kurang.` : `${added} nomor terisi otomatis. Jangan lupa simpan.`, missing ? "warning" : "success");
  }

  async function save(): Promise<boolean> {
    if (!pkg) return false;
    setBusy("save");
    try {
      const items = slots.flatMap((id, i) => (id ? [{ questionNumber: i + 1, questionId: id }] : []));
      const p = await send<PackageDetail>(`/api/admin/packages/${pkg.id}`, "PUT", { items });
      applyPkg(p);
      setValidation(null);
      toast("Susunan paket tersimpan.");
      await loadEvents();
      return true;
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Paket gagal disimpan.", "danger");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function validate() {
    if (!pkg) return;
    if (dirty && !(await save())) return;
    setBusy("validate");
    try {
      const v = await send<Validation & { packageStatus: PackageStatus }>(`/api/admin/packages/${pkg.id}/validate`, "POST");
      setValidation(v);
      setPkg((p) => (p ? { ...p, packageStatus: v.packageStatus } : p));
      toast(v.valid ? `Paket valid · total ${v.maxPoints} poin.` : `${v.problems.length} masalah ditemukan.`, v.valid ? "success" : "warning");
      await loadEvents();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Validasi gagal.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function lock(reason: string) {
    if (!pkg) return;
    setBusy("lock");
    try {
      await send(`/api/admin/packages/${pkg.id}/lock`, "POST", { reason });
      toast("Paket dikunci dan siap dipakai ujian.");
      await Promise.all([loadPkg(pkg.id), loadEvents()]);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Paket gagal dikunci.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function unlock(reason: string) {
    if (!pkg) return;
    setBusy("unlock");
    try {
      await send(`/api/admin/packages/${pkg.id}/unlock`, "POST", { reason });
      toast("Kunci paket dibuka. Paket bisa diubah lagi; kunci kembali sebelum ujian dimulai.");
      await Promise.all([loadPkg(pkg.id), loadEvents()]);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Kunci paket gagal dibuka.", "danger");
    } finally {
      setBusy("");
    }
  }

  async function applyRules() {
    if (!pkg) return;
    setBusy("rules");
    try {
      await send(`/api/admin/packages/${pkg.id}/scoring-rules`, "POST");
      toast("Aturan skor standar dipasang untuk event ini.");
      await Promise.all([loadPkg(pkg.id), loadEvents()]);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Aturan skor gagal dipasang.", "danger");
    } finally {
      setBusy("");
    }
  }

  const pickRule = pickFor ? ruleFor(pickFor) : undefined;
  const pickList = useMemo(() => {
    if (!pkg || !pickFor) return [];
    const used = new Set(slots.filter(Boolean) as string[]);
    const needle = pickQuery.trim().toLowerCase();
    return pkg.questions.filter(
      (q) =>
        q.status === "APPROVED" &&
        !q.isAnnulled &&
        (!pickRule || q.difficulty === pickRule.difficulty) &&
        (!used.has(q.id) || q.id === slots[pickFor - 1]) &&
        (!needle || q.content.toLowerCase().includes(needle)),
    );
  }, [pkg, pickFor, pickRule, slots, pickQuery]);

  const totalSubjects = allSubjects.length;
  const lockedCount = allSubjects.filter((s) => s.packageStatus === "LOCKED").length;
  const validatedCount = allSubjects.filter((s) => s.packageStatus === "VALIDATED").length;
  const short = allSubjects.filter((s) => s.packageStatus !== "LOCKED" && DIFFICULTIES.some((d) => s.pool[d] < DIFF_NEED[d])).length;

  return (
    <>
      <PageHeader title="Kelola Soal" subtitle="Susun paket 30 nomor per jadwal mapel, validasi, lalu kunci agar siap dipakai ujian." showBack={false}>
        <Link href="/admin/bank-soal" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-canvas">
          <Icon name="book" size={18} />
          Bank soal
        </Link>
      </PageHeader>

      <section aria-label="Ringkasan paket" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Paket terkunci" value={`${lockedCount}/${totalSubjects}`} hint="Siap dipakai ujian" icon="lock" tone="navy" />
        <AdminStat label="Valid, belum dikunci" value={validatedCount} hint="Tinggal dikunci" icon="check" tone="green" />
        <AdminStat label="Soal disetujui kurang" value={short} hint="Jadwal mapel belum cukup soal" icon="warning" tone={short ? "red" : "blue"} />
        <AdminStat label="Event" value={events.length} hint="Selain arsip" icon="calendar" tone="blue" />
      </section>

      {loadError && <Note tone="warning">{loadError}</Note>}

      <section aria-label="Jadwal mapel" className="flex flex-col gap-4 rounded-[24px] bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Kesiapan paket per jadwal mapel</h2>
          <div className="w-full sm:w-80">
            <SelectInput
              aria-label="Pilih event"
              value={eventId}
              onChange={(e) => {
                setEventId(e.target.value);
                setCsId("");
                setPkg(null);
              }}
              options={events.map((e) => ({ value: e.id, label: `${e.name}${e.isDemo ? " (demo)" : ""} · ${e.subjects.filter((s) => s.packageStatus === "LOCKED").length}/${e.subjects.length} terkunci` }))}
            />
          </div>
        </div>
        {event && !event.hasScoringRules && <Note tone="warning">Event ini belum punya aturan skor. Buka salah satu jadwal mapel lalu pasang aturan skor standar sebelum menyusun paket.</Note>}
        {subjects.length === 0 ? (
          <p className="rounded-2xl bg-canvas p-6 text-center text-sm text-ink-muted">Event ini belum memiliki jadwal mapel.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {subjects.map((s) => {
              const ready = DIFFICULTIES.every((d) => s.pool[d] >= DIFF_NEED[d]);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setCsId(s.id)}
                    className={cx(
                      "flex w-full flex-col gap-2 rounded-2xl border p-4 text-left transition hover:border-brand-blue",
                      csId === s.id ? "border-brand-blue bg-brand-blue-soft/40" : "border-line bg-surface",
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="flex flex-col">
                        <span className="font-semibold">{s.subjectName}</span>
                        <span className="text-xs text-ink-muted">
                          {s.levelName} · {fmtDate(s.windowStartAt, true)}
                        </span>
                      </span>
                      <StatusPill status={PKG_LABEL[s.packageStatus].status} label={PKG_LABEL[s.packageStatus].label} />
                    </span>
                    <ProgressBar value={s.filled} max={s.questionCount} label={`Terisi ${s.filled} dari ${s.questionCount}`} barClassName={s.filled === s.questionCount ? "bg-success" : "bg-warning"} />
                    <span className="flex flex-wrap items-center justify-between gap-1 text-xs text-ink-muted">
                      <span className="tabular">
                        {s.filled}/{s.questionCount} nomor terisi
                      </span>
                      {s.packageStatus !== "LOCKED" && (
                        <span className={cx("tabular", ready ? "text-success" : "text-danger")}>
                          Bank: {DIFFICULTIES.map((d) => `${s.pool[d]}/${DIFF_NEED[d]}`).join(" · ")}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {csId && !pkg && <div className="rounded-[24px] bg-surface p-10 text-center text-sm text-ink-muted">Memuat paket…</div>}

      {pkg && pkg.id === csId && (
        <section aria-label="Susun paket" className="flex flex-col gap-4 rounded-[24px] bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                {locked && <Icon name="lock" size={18} />}
                Paket {pkg.subjectName} · {pkg.levelName}
              </h2>
              <p className="text-sm text-ink-muted">
                {pkg.eventName} · ujian {fmtDate(pkg.windowStartAt, true)} · {filled}/{FIXED_PACKAGE_TOTAL_QUESTIONS} terisi · {maxPoints}/{FIXED_PACKAGE_MAX_POINTS} poin · {shortage ? `kurang ${shortage} soal` : "kuota lengkap"}
                {dirty && <span className="font-semibold text-warning"> · ada perubahan belum disimpan</span>}
              </p>
            </div>
            <StatusPill status={PKG_LABEL[pkg.packageStatus].status} label={PKG_LABEL[pkg.packageStatus].label} />
          </div>

          {locked ? (
            <Note>
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span>Paket terkunci{pkg.lockedAt ? ` sejak ${fmtDate(pkg.lockedAt, true)}` : ""} dan hanya bisa dibaca. Perbaikan soal setelah ujian dilakukan lewat anulir di Bank Soal.</span>
                {canUnlock && (
                  <AdminButton icon="lock" disabled={busy !== ""} onClick={() => setUnlockOpen(true)}>
                    {busy === "unlock" ? "Membuka…" : "Buka kunci"}
                  </AdminButton>
                )}
              </span>
            </Note>
          ) : pkg.rules.length === 0 ? (
            <Note tone="warning">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span>Event ini belum punya aturan skor. Aturan standar: nomor 1–9 Mudah 2 poin, 10–17 Sedang 3 poin, 18–24 Sulit 4 poin, 25–30 Sangat Sulit 5 poin (maks. 100).</span>
                {canLock ? (
                  <AdminButton variant="primary" disabled={busy !== ""} onClick={() => void applyRules()}>
                    Pasang aturan standar
                  </AdminButton>
                ) : (
                  <span className="text-xs">Minta Panitia/Super Admin memasang aturan skor.</span>
                )}
              </span>
            </Note>
          ) : (
            <div className="flex flex-wrap gap-2">
              <AdminButton icon="refresh" disabled={busy !== ""} onClick={autoFill}>
                Isi otomatis
              </AdminButton>
              <AdminButton icon="trash" disabled={busy !== "" || filled === 0} onClick={() => setClearOpen(true)}>
                Kosongkan
              </AdminButton>
              {dirty && (
                <AdminButton disabled={busy !== ""} onClick={() => applyPkg(pkg)}>
                  Batalkan perubahan
                </AdminButton>
              )}
              <AdminButton icon="check" disabled={busy !== "" || !dirty} onClick={() => void save()}>
                {busy === "save" ? "Menyimpan…" : "Simpan draf"}
              </AdminButton>
              <AdminButton icon="clipboard" disabled={busy !== ""} onClick={() => void validate()}>
                {busy === "validate" ? "Memvalidasi…" : "Validasi"}
              </AdminButton>
              {canLock && (
                <AdminButton
                  variant="primary"
                  icon="lock"
                  disabled={busy !== "" || dirty || pkg.packageStatus !== "VALIDATED" || filled < FIXED_PACKAGE_TOTAL_QUESTIONS}
                  onClick={() => setLockOpen(true)}
                  title={filled < FIXED_PACKAGE_TOTAL_QUESTIONS ? "Paket harus lengkap 30 soal sebelum dikunci/dipublikasikan" : pkg.packageStatus !== "VALIDATED" ? "Validasi paket terlebih dahulu" : undefined}
                >
                  Kunci paket
                </AdminButton>
              )}
            </div>
          )}

          {validation && (
            <div className={cx("rounded-2xl border p-4 text-sm", validation.valid ? "border-success/40 bg-success-soft/40" : "border-danger/40 bg-danger-soft/40")}>
              {validation.valid ? (
                <p className="font-medium text-success">Paket valid: {validation.filled}/{validation.required} nomor, total {validation.maxPoints} poin.{canLock ? " Siap dikunci." : " Minta Panitia/Super Admin mengunci."}</p>
              ) : (
                <>
                  <p className="font-medium text-danger">{validation.problems.length} masalah:</p>
                  <ul className="mt-1 max-h-48 list-disc overflow-y-auto pl-5 text-xs">
                    {validation.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {pkg.rules.map((rule) => {
            const nums = Array.from({ length: rule.numberTo - rule.numberFrom + 1 }, (_, i) => rule.numberFrom + i).filter((n) => n <= pkg.questionCount);
            const bandFilled = nums.filter((n) => slots[n - 1]).length;
            const available = pkg.questions.filter((q) => q.status === "APPROVED" && !q.isAnnulled && q.difficulty === rule.difficulty).length;
            return (
              <div key={rule.difficulty} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft pb-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <DifficultyBadge d={rule.difficulty} />
                    Nomor {rule.numberFrom}–{rule.numberTo} · {rule.points} poin
                  </span>
                  <span className={cx("tabular text-xs", available < nums.length ? "text-danger" : "text-ink-muted")}>
                    {bandFilled}/{nums.length} terisi · {available} soal disetujui di bank
                  </span>
                </div>
                <ol className="flex flex-col gap-1.5">
                  {nums.map((n) => {
                    const id = slots[n - 1];
                    const q = id ? qById.get(id) : undefined;
                    const issue = slotIssue(n);
                    return (
                      <li key={n} className={cx("flex items-center gap-3 rounded-2xl px-3 py-2", issue ? "bg-danger-soft/50" : "bg-canvas")}>
                        <span className="tabular flex size-9 flex-none items-center justify-center rounded-full bg-surface text-sm font-semibold">{n}</span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          {q ? (
                            <>
                              <span className="line-clamp-2 text-sm">{q.content}</span>
                              <span className="text-xs text-ink-muted">
                                Kunci {q.options.find((o) => o.isCorrect)?.label ?? "–"} · {q.options.length} opsi
                                {issue && <span className="font-semibold text-danger"> · {issue}</span>}
                              </span>
                            </>
                          ) : (
                            <span className="text-sm text-ink-muted italic">Kosong</span>
                          )}
                        </span>
                        {!locked && (
                          <span className="flex flex-none gap-1">
                            <AdminButton
                              className="min-h-9 px-3"
                              onClick={() => {
                                setPickQuery("");
                                setPickFor(n);
                              }}
                            >
                              {q ? "Ganti" : "Pilih"}
                            </AdminButton>
                            {q && (
                              <button
                                type="button"
                                aria-label={`Kosongkan nomor ${n}`}
                                onClick={() => {
                                  setSlots(slots.map((s, i) => (i === n - 1 ? null : s)));
                                  setValidation(null);
                                }}
                                className="flex size-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-danger"
                              >
                                <Icon name="close" size={16} />
                              </button>
                            )}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </section>
      )}

      <SidePanel
        open={pickFor !== null}
        onClose={() => setPickFor(null)}
        wide
        title={`Pilih soal untuk nomor ${pickFor ?? ""}`}
        subtitle={pickRule ? `${DIFF_LABEL[pickRule.difficulty]} · ${pickRule.points} poin · ${pickList.length} soal disetujui tersedia` : undefined}
      >
        <div className="flex flex-col gap-3">
          <input
            value={pickQuery}
            onChange={(e) => setPickQuery(e.target.value)}
            placeholder="Cari isi soal…"
            aria-label="Cari soal"
            className="h-11 w-full rounded-2xl border border-transparent bg-canvas px-4 text-sm outline-none focus:border-brand-blue focus:bg-surface"
          />
          {pickList.length === 0 && (
            <p className="rounded-2xl bg-canvas p-6 text-center text-sm text-ink-muted">
              Tidak ada soal disetujui yang cocok. Tambah atau setujui soal di <Link href="/admin/bank-soal" className="underline">Bank Soal</Link>.
            </p>
          )}
          {pickList.map((q) => {
            const elsewhere = q.packages.filter((p) => p.competitionSubjectId !== pkg?.id);
            const current = pickFor !== null && slots[pickFor - 1] === q.id;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  if (pickFor === null) return;
                  setSlots(slots.map((s, i) => (i === pickFor - 1 ? q.id : s)));
                  setValidation(null);
                  setPickFor(null);
                }}
                className={cx("flex flex-col gap-1.5 rounded-2xl border p-3 text-left transition hover:border-brand-blue", current ? "border-brand-blue bg-brand-blue-soft/40" : "border-line")}
              >
                <span className="text-sm whitespace-pre-wrap">{q.content}</span>
                {q.mediaFileKeys.length > 0 && (
                  <span className="flex flex-wrap gap-2">
                    {q.mediaFileKeys.map((key, i) => (
                      // eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route admin
                      <img key={key} src={adminQuestionMediaUrl(key)} alt={`Gambar soal ${i + 1}`} loading="lazy" className="h-16 w-24 rounded-lg border border-line bg-canvas object-contain" />
                    ))}
                  </span>
                )}
                <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
                  {q.options.map((o) => (
                    <span key={o.label} className={cx("inline-flex items-center gap-1.5", o.isCorrect && "font-semibold text-success")}>
                      {o.label}. {o.content}
                      {o.mediaFileKey && (
                        // eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route admin
                        <img src={adminQuestionMediaUrl(o.mediaFileKey)} alt={`Gambar opsi ${o.label}`} loading="lazy" className="h-8 w-12 rounded border border-line bg-canvas object-contain" />
                      )}
                    </span>
                  ))}
                </span>
                {elsewhere.length > 0 && <span className="text-xs text-warning">Juga dipakai: {elsewhere.map((p) => `${p.eventName} no. ${p.number}`).join(", ")}</span>}
              </button>
            );
          })}
        </div>
      </SidePanel>

      <ConfirmDialog
        open={lockOpen}
        onClose={() => setLockOpen(false)}
        title="Kunci paket soal?"
        text="Setelah dikunci, nomor, soal, dan poin tidak bisa diubah lagi dan paket langsung dipakai saat jendela ujian dibuka. Aturan skor event juga ikut terkunci."
        confirmLabel="Kunci paket"
        requireReason
        onConfirm={(reason) => void lock(reason)}
      />
      <ConfirmDialog
        open={unlockOpen}
        onClose={() => setUnlockOpen(false)}
        title="Buka kunci paket soal?"
        text="Hanya bisa selama belum ada peserta yang memulai ujian mapel ini. Paket kembali bisa diubah dan peserta TIDAK bisa memulai ujian sampai paket dikunci lagi. Tindakan dicatat di audit log."
        danger
        confirmLabel="Buka kunci"
        requireReason
        onConfirm={(reason) => void unlock(reason)}
      />
      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Kosongkan semua nomor?"
        text="Hanya mengubah susunan di layar. Tekan Simpan draf untuk menyimpan."
        danger
        confirmLabel="Kosongkan"
        onConfirm={() => {
          setSlots(slots.map(() => null));
          setValidation(null);
        }}
      />
    </>
  );
}

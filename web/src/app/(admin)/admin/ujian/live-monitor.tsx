"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Card, ProgressBar, cx } from "@/components/ui/primitives";
import {
  AdminButton,
  DataTable,
  Field,
  RowAction,
  Segmented,
  SelectInput,
  SidePanel,
  StatusPill,
  TextArea,
  Toggle,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { useSessionUser } from "@/components/layout/session-user";
import { readJson } from "@/lib/read-json";
import type { ExamSession } from "./exam-types";
import { deadline, remaining } from "./exam-utils";
import type { Sim } from "./exam-manager";

const connPill: Record<ExamSession["connection"], { status: string; label: string }> = {
  ONLINE: { status: "ACTIVE", label: "Online" },
  UNSTABLE: { status: "PENDING", label: "Tidak stabil" },
  OFFLINE: { status: "FAILED", label: "Offline" },
};

function SessionPill({ s }: { s: ExamSession }) {
  if (s.status === "ABSENT") return <StatusPill status="EXPIRED" label="Tidak hadir" />;
  if (s.status === "SUBMITTED")
    return <StatusPill status="SUBMITTED" label={s.submitMode === "AUTO" ? "Dikumpulkan (otomatis)" : "Dikumpulkan"} />;
  return <StatusPill status={s.status} />;
}

type Minutes = "5" | "10" | "15" | "30";
type SessionAction = "unlock" | "reset";

/** Sama dengan SESSION_REASON_MIN di server (session-policy.ts). */
const REASON_MIN = 10;

const ACTION_TEXT: Record<SessionAction, { title: string; confirm: string; done: string; text: string }> = {
  unlock: {
    title: "Buka kunci perangkat",
    confirm: "Buka kunci",
    done: "Kunci perangkat dibuka untuk",
    text: "Sesi dilepas dari perangkat yang macet. Jawaban dan sisa waktu tidak berubah; perangkat pertama yang masuk lagi ke ruang ujian menjadi perangkat aktif.",
  },
  reset: {
    title: "Reset sesi ujian",
    confirm: "Reset sesi",
    done: "Sesi direset untuk",
    text: "Semua jawaban sesi ini dihapus, hasil penilaian lama tidak berlaku, dan waktu ujian dimulai ulang SEKARANG dengan durasi penuh (tetap dibatasi akhir jendela). Hanya bisa sebelum batas mulai ujian lewat dan sebelum hasil masuk ranking/sertifikat. Salinan jawaban lama disimpan di audit log.",
  },
};

export function LiveMonitor({
  sim,
  onChanged,
  selected,
  onSelect,
  auto,
  onAuto,
  onRefresh,
  onShowWindows,
}: {
  sim: Sim;
  onChanged: () => void;
  selected: string;
  onSelect: (id: string) => void;
  auto: boolean;
  onAuto: (v: boolean) => void;
  onRefresh: () => void;
  onShowWindows: () => void;
}) {
  const toast = useToast();
  const user = useSessionUser();
  const canManage = user.role === "SUPER_ADMIN" || user.role === "ADMIN";
  const [detailId, setDetailId] = useState<string | null>(null);
  const [extend, setExtend] = useState<ExamSession[] | null>(null);
  const [minutes, setMinutes] = useState<Minutes>("10");
  const [reason, setReason] = useState("");
  const [action, setAction] = useState<{ kind: SessionAction; session: ExamSession } | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [busy, setBusy] = useState(false);

  const monitorable = sim.windows.filter(
    (w) => w.windowStatus === "OPEN" || sim.sessions.some((s) => s.windowId === w.id),
  );
  const w = monitorable.find((x) => x.id === selected) ?? monitorable.find((x) => x.windowStatus === "OPEN");
  const rows = w ? sim.sessions.filter((s) => s.windowId === w.id) : [];
  const detail = sim.sessions.find((s) => s.id === detailId) ?? null;

  if (!w) {
    const next = sim.windows
      .filter((x) => x.windowStatus === "SCHEDULED")
      .sort((x, y) => new Date(x.windowStart).getTime() - new Date(y.windowStart).getTime())[0];
    return (
      <Card className="flex flex-col items-center gap-3 py-14 text-center">
        <Icon name="clock" size={28} className="text-ink-muted" />
        <p className="font-semibold">Tidak ada ujian berlangsung</p>
        <p className="max-w-md text-sm text-ink-muted">
          Monitor aktif saat jendela ujian dibuka.{" "}
          {next
            ? `Jadwal terdekat: ${next.subjectName} ${next.levelName} · ${next.eventName}, ${new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(new Date(next.windowStart))} WIB.`
            : "Belum ada jadwal ujian berikutnya."}
        </p>
        <AdminButton icon="calendar" onClick={onShowWindows}>
          Lihat jendela ujian
        </AdminButton>
      </Card>
    );
  }

  const count = (st: ExamSession["status"]) => rows.filter((s) => s.status === st).length;
  const manual = rows.filter((s) => s.status === "SUBMITTED" && s.submitMode !== "AUTO").length;
  const autoSub = rows.filter((s) => s.status === "SUBMITTED" && s.submitMode === "AUTO").length;
  const conn = rows.filter((s) => s.status === "IN_PROGRESS" && s.connection !== "ONLINE").length;
  const needsReview = rows.filter((s) => s.reviewRequired).length;

  const counters = [
    { label: "Belum mulai", value: count("NOT_STARTED"), cls: "bg-canvas text-ink" },
    { label: "Sedang mengerjakan", value: count("IN_PROGRESS"), cls: "bg-brand-blue-soft text-brand-blue-deep" },
    { label: "Dikumpulkan", value: manual + autoSub, hint: `${manual} manual · ${autoSub} otomatis`, cls: "bg-success-soft text-success" },
    { label: "Tidak hadir", value: count("ABSENT"), cls: "bg-warning-soft text-warning" },
    { label: "Gangguan koneksi", value: conn, cls: conn ? "bg-danger-soft text-danger" : "bg-canvas text-ink" },
    { label: "Perlu pemeriksaan", value: needsReview, hint: `Ambang ${sim.violationReviewThreshold} pelanggaran`, cls: needsReview ? "bg-warning-soft text-warning" : "bg-canvas text-ink" },
  ];

  const series = sim.series[w.id] ?? [];
  const maxSave = Math.max(...series.map((p) => p.saves), 1);
  const totalErr = series.reduce((n, p) => n + p.errors, 0);

  const askExtend = (list: ExamSession[]) => {
    if (!canManage) {
      toast("Perpanjangan waktu hanya dapat dilakukan Super Admin atau Admin", "warning");
      return;
    }
    const eligible = list.filter((s) => s.status === "IN_PROGRESS");
    if (!eligible.length) {
      toast("Perpanjangan hanya untuk sesi yang sedang mengerjakan", "warning");
      return;
    }
    setReason("");
    setMinutes("10");
    setExtend(eligible);
  };

  const doExtend = async () => {
    if (!extend) return;
    const m = Number(minutes);
    const failed: string[] = [];
    let lastError = "";
    for (const s of extend) {
      const res = await fetch(`/api/admin/exams/sessions/${s.id}/extend`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ minutes: m, reason }),
      });
      if (!res.ok) {
        failed.push(s.name);
        const body = await readJson(res);
        lastError = body.error?.message ?? lastError;
      }
    }
    const ok = extend.length - failed.length;
    if (ok > 0) {
      toast(
        ok === 1 ? `Waktu ${extend[0].name} diperpanjang ${m} menit (tercatat di audit log)` : `${ok} sesi diperpanjang ${m} menit (tercatat di audit log)`,
      );
      onChanged();
    }
    if (failed.length) toast(`Gagal memperpanjang ${failed.join(", ")}: ${lastError}`, "danger");
    setExtend(null);
  };

  const askAction = (kind: SessionAction, s: ExamSession) => {
    if (!canManage) {
      toast("Aksi sesi hanya dapat dilakukan Super Admin atau Admin", "warning");
      return;
    }
    if (kind === "unlock" && !s.deviceLocked) {
      toast(`Sesi ${s.name} tidak sedang terkunci ke perangkat`, "warning");
      return;
    }
    if (kind === "reset" && s.status !== "IN_PROGRESS" && s.status !== "SUBMITTED") {
      toast("Reset hanya untuk sesi yang sudah dimulai", "warning");
      return;
    }
    setActionReason("");
    setAction({ kind, session: s });
  };

  const doAction = async () => {
    if (!action || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/exams/sessions/${action.session.id}/${action.kind}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: actionReason.trim() }),
      });
      const body = await readJson(res);
      if (!res.ok) {
        toast(body.error?.message ?? "Aksi gagal.", "danger");
        return;
      }
      toast(`${ACTION_TEXT[action.kind].done} ${action.session.name} (tercatat di audit log)`);
      setAction(null);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const askVoid = (s: ExamSession) => {
    // Pembatalan sesi (VOID) belum memiliki endpoint di mesin ujian; tidak ada perubahan data.
    toast(`Pembatalan sesi ${s.name} belum tersedia: belum ada aksi VOID di mesin ujian.`, "warning");
  };

  const exportLog = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [["No. peserta", "Nama", "Sekolah", "Waktu", "Aktivitas"].map(esc).join(",")];
    rows.forEach((s) =>
      s.timeline.forEach((t) => lines.push([s.participantNo, s.name, s.school, t.at, t.text].map(esc).join(","))),
    );
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `log-aktivitas-${w.id}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`Log aktivitas ${rows.length} sesi diekspor`);
  };

  const columns: Column<ExamSession>[] = [
    {
      key: "name",
      header: "Peserta",
      sortable: true,
      render: (s) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{s.name}</span>
          <span className="truncate text-xs text-ink-muted">
            {s.participantNo} · {s.school}, {s.city}
          </span>
        </span>
      ),
    },
    { key: "status", header: "Status", sortable: true, render: (s) => <SessionPill s={s} /> },
    {
      key: "answered",
      header: "Terjawab",
      sortable: true,
      render: (s) => (
        <span className="flex min-w-24 flex-col gap-1">
          <span className="tabular text-xs">{s.answered}/30</span>
          <ProgressBar value={s.answered} max={30} label={`Progres ${s.name}`} barClassName={s.status === "VOID" ? "bg-danger" : "bg-brand-blue"} />
        </span>
      ),
    },
    {
      key: "remaining",
      header: "Sisa waktu",
      align: "right",
      sortable: true,
      value: (s) => remaining(s, sim.clock) ?? -1,
      render: (s) => {
        const left = remaining(s, sim.clock);
        if (left === null) return <span className="text-ink-muted">—</span>;
        return (
          <span className={cx("tabular font-medium", left <= 10 && "text-danger")}>
            {left} mnt{s.extraMinutes ? <span className="block text-xs text-warning">+{s.extraMinutes} diperpanjang</span> : null}
          </span>
        );
      },
    },
    {
      key: "activity",
      header: "Aktivitas",
      secondary: true,
      value: (s) => s.tabSwitches + s.offline + s.deviceChanges,
      sortable: true,
      render: (s) => (
        <span className="flex gap-3 text-xs text-ink-muted">
          <span title="Jumlah pelanggaran tercatat" className={cx(s.reviewRequired && "font-semibold text-warning")}>
            Pelanggaran {s.tabSwitches}
          </span>
          <span title="Offline" className={cx(s.offline >= 2 && "font-semibold text-danger")}>
            Off {s.offline}
          </span>
          <span title="Percobaan membuka sesi dari perangkat atau tab lain" className={cx(s.deviceChanges > 0 && "font-semibold text-warning")}>
            Perangkat lain {s.deviceChanges}
          </span>
          {s.reviewRequired && <span className="rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning">Periksa</span>}
        </span>
      ),
    },
    {
      key: "connection",
      header: "Koneksi",
      sortable: true,
      render: (s) =>
        s.status === "IN_PROGRESS" ? (
          <StatusPill status={connPill[s.connection].status} label={connPill[s.connection].label} />
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "lastSave",
      header: "Autosave",
      align: "right",
      secondary: true,
      sortable: true,
      render: (s) => <span className="tabular text-[13px]">{s.lastSave || "—"}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Pemilih & kontrol */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <Field label="Event-mapel yang dipantau">
            {(id) => (
              <SelectInput
                id={id}
                value={w.id}
                onChange={(e) => {
                  onSelect(e.target.value);
                  setDetailId(null);
                }}
                options={monitorable.map((x) => ({
                  value: x.id,
                  label: `${x.subjectName} ${x.levelName} — ${x.eventName} (${x.windowStatus === "OPEN" ? "dibuka" : x.windowStatus === "CLOSED" ? "ditutup" : "terjadwal"})`,
                }))}
              />
            )}
          </Field>
        </div>
        <div className="flex min-h-12 items-center gap-3 rounded-full bg-surface px-4">
          <span className={cx("size-2 rounded-full", auto ? "animate-pulse bg-success" : "bg-line")} />
          <span className="text-sm">Pembaruan otomatis 15 dtk</span>
          <Toggle
            checked={auto}
            label="Pembaruan otomatis"
            onChange={(v) => {
              onAuto(v);
              toast(v ? "Pembaruan otomatis aktif" : "Pembaruan otomatis dijeda", "info");
            }}
          />
        </div>
        <AdminButton icon="refresh" onClick={onRefresh}>
          Perbarui · {sim.clock}
        </AdminButton>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <StatusPill status={w.windowStatus} />
        <span>
          Jendela {w.windowStart.slice(11, 16)}–{w.windowEnd.slice(11, 16)} WIB · batas mulai {w.startClose.slice(11, 16)} ·{" "}
          {w.duration} menit · paket {w.packageStatus === "LOCKED" ? "terkunci" : "belum terkunci"}
        </span>
        <span className="ml-auto">Diperbarui {sim.clock} WIB</span>
      </div>

      {/* Penghitung */}
      <section aria-label="Penghitung sesi" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {counters.map((c) => (
          <div key={c.label} className={cx("flex flex-col gap-1 rounded-[24px] p-5", c.cls)}>
            <span className="text-[13px] opacity-80">{c.label}</span>
            <span className="tabular text-3xl leading-tight font-semibold tracking-tight">{c.value}</span>
            {c.hint && <span className="text-xs opacity-80">{c.hint}</span>}
          </div>
        ))}
      </section>

      {/* Grafik autosave */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Autosave per menit</h2>
          <span className="text-sm text-ink-muted">
            30 menit terakhir · <span className={cx(totalErr > 0 && "font-medium text-danger")}>{totalErr} galat</span>
          </span>
        </div>
        <div className="flex h-40 items-end gap-[3px]" role="img" aria-label={`Grafik autosave per menit, ${totalErr} galat dalam 30 menit`}>
          {series.map((p) => (
            <div key={p.minute} className="group relative flex h-full flex-1 flex-col justify-end" title={`${p.minute} · ${p.saves} autosave · ${p.errors} galat`}>
              {p.errors > 0 && (
                <span className="mx-auto mb-1 size-1.5 rounded-full bg-danger" aria-hidden />
              )}
              <div
                className="rounded-t-[4px] bg-brand-blue/80 transition-colors group-hover:bg-brand-navy"
                style={{ height: `${Math.max(4, (p.saves / maxSave) * 100)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-ink-muted">
          <span>{series[0].minute}</span>
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-brand-blue/80" />Autosave</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-danger" />Galat</span>
          </span>
          <span>{series[series.length - 1].minute}</span>
        </div>
      </Card>

      {/* Daftar sesi */}
      <DataTable
        key={w.id}
        rows={rows}
        columns={columns}
        getKey={(s) => s.id}
        searchText={(s) => `${s.name} ${s.participantNo} ${s.school} ${s.city}`}
        searchPlaceholder="Cari nama, nomor peserta, atau sekolah…"
        filters={[
          {
            key: "status",
            label: "Status",
            options: [
              { value: "NOT_STARTED", label: "Belum mulai" },
              { value: "IN_PROGRESS", label: "Mengerjakan" },
              { value: "SUBMITTED", label: "Dikumpulkan" },
              { value: "ABSENT", label: "Tidak hadir" },
              { value: "VOID", label: "Dibatalkan" },
            ],
            get: (s) => s.status,
          },
          {
            key: "conn",
            label: "Koneksi",
            options: [
              { value: "ONLINE", label: "Online" },
              { value: "UNSTABLE", label: "Tidak stabil" },
              { value: "OFFLINE", label: "Offline" },
            ],
            get: (s) => (s.status === "IN_PROGRESS" ? s.connection : ""),
          },
        ]}
        pageSize={10}
        emptyText={rows.length ? "Tidak ada sesi sesuai filter" : "Belum ada sesi pada jendela ini"}
        exportName={`sesi-${w.id}`}
        toolbar={
          <AdminButton icon="download" onClick={exportLog}>
            Ekspor log aktivitas
          </AdminButton>
        }
        onRowClick={(s) => setDetailId(s.id)}
        selectable
        bulkActions={(sel, clear) => (
          <AdminButton
            variant="lime"
            icon="clock"
            onClick={() => {
              askExtend(sel);
              clear();
            }}
          >
            Perpanjang waktu
          </AdminButton>
        )}
        rowActions={(s) => (
          <>
            <RowAction icon="clock" label={`Perpanjang waktu ${s.name}`} onClick={() => askExtend([s])} />
            {s.deviceLocked && <RowAction icon="lock" label={`Buka kunci perangkat ${s.name}`} onClick={() => askAction("unlock", s)} />}
            {(s.status === "IN_PROGRESS" || s.status === "SUBMITTED") && (
              <RowAction icon="refresh" tone="danger" label={`Reset sesi ${s.name}`} onClick={() => askAction("reset", s)} />
            )}
            <RowAction icon="close" tone="danger" label={`Batalkan sesi ${s.name}`} onClick={() => askVoid(s)} />
          </>
        )}
      />

      {/* Detail sesi */}
      <SidePanel
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail?.name ?? ""}
        subtitle={detail && `${detail.participantNo} · ${detail.school}, ${detail.city}`}
        footer={
          detail && (
            <>
              <AdminButton variant="ghost" icon="close" onClick={() => askVoid(detail)}>
                Batalkan sesi
              </AdminButton>
              {detail.deviceLocked && (
                <AdminButton icon="lock" onClick={() => askAction("unlock", detail)}>
                  Buka kunci perangkat
                </AdminButton>
              )}
              {(detail.status === "IN_PROGRESS" || detail.status === "SUBMITTED") && (
                <AdminButton icon="refresh" onClick={() => askAction("reset", detail)}>
                  Reset sesi
                </AdminButton>
              )}
              <AdminButton variant="primary" icon="clock" onClick={() => askExtend([detail])}>
                Perpanjang waktu
              </AdminButton>
            </>
          )
        }
      >
        {detail && (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-3">
              {[
                ["Status", <SessionPill key="s" s={detail} />],
                ["Pemeriksaan", detail.reviewRequired ? "Perlu ditinjau admin" : "Tidak ditandai"],
                ["Pelanggaran tercatat", detail.tabSwitches],
                ["Perangkat", detail.device],
                ["Mulai", detail.startedAt ? `${detail.startedAt} WIB` : "—"],
                ["Batas selesai", detail.startedAt ? `${deadline(detail)} WIB` : "—"],
                ["Terjawab", `${detail.answered} dari 30`],
                ["Autosave terakhir", detail.lastSave ? `${detail.lastSave} WIB` : "—"],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex flex-col gap-1 rounded-2xl bg-canvas p-3.5">
                  <dt className="text-xs text-ink-muted">{k}</dt>
                  <dd className="text-sm font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold tracking-tight">Jawaban tersimpan</h3>
              <div className="grid grid-cols-10 gap-1.5" aria-label={`${detail.answered} nomor terjawab`}>
                {Array.from({ length: 30 }, (_, i) => (
                  <span
                    key={i}
                    className={cx(
                      "flex aspect-square items-center justify-center rounded-lg text-[11px] font-medium",
                      i < detail.answered ? "bg-brand-navy text-white" : "bg-canvas text-ink-muted",
                    )}
                  >
                    {i + 1}
                  </span>
                ))}
              </div>
              <p className="text-xs text-ink-muted">Metadata saja — isi jawaban dan kunci tidak ditampilkan untuk panitia.</p>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold tracking-tight">Linimasa aktivitas</h3>
              <ol className="flex flex-col">
                {detail.timeline.map((t, i) => (
                  <li key={`${t.at}-${i}`} className="flex gap-3">
                    <span className="flex flex-col items-center">
                      <span
                        className={cx(
                          "mt-1.5 size-2.5 flex-none rounded-full",
                          { default: "bg-line", warning: "bg-warning", danger: "bg-danger", success: "bg-success" }[t.tone],
                        )}
                      />
                      <span className="w-px flex-1 bg-line-soft" />
                    </span>
                    <span className="flex flex-col pb-3">
                      <span className="tabular text-xs text-ink-muted">{t.at}</span>
                      <span className="text-sm">{t.text}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </SidePanel>

      {/* Perpanjang waktu */}
      <SidePanel
        open={extend !== null}
        onClose={() => setExtend(null)}
        title="Perpanjang waktu"
        subtitle={
          extend && (extend.length === 1 ? `${extend[0].name} · ${extend[0].participantNo}` : `${extend.length} sesi terpilih`)
        }
        footer={
          <>
            <AdminButton onClick={() => setExtend(null)}>Batal</AdminButton>
            <AdminButton variant="primary" icon="clock" disabled={reason.trim().length < REASON_MIN} onClick={doExtend}>
              Perpanjang {minutes} menit
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Tambahan waktu</span>
            <Segmented<Minutes>
              id="ujian-extend"
              label="Tambahan waktu"
              value={minutes}
              onChange={setMinutes}
              options={[
                { value: "5", label: "5 menit" },
                { value: "10", label: "10 menit" },
                { value: "15", label: "15 menit" },
                { value: "30", label: "30 menit" },
              ]}
            />
          </div>
          <Field label="Alasan (wajib, tercatat di audit log)" hint={`Minimal ${REASON_MIN} karakter, mis. gangguan listrik di sekolah.`}>
            {(id) => (
              <TextArea
                id={id}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tulis alasan perpanjangan…"
              />
            )}
          </Field>
          <p className="text-xs text-ink-muted">
            Perpanjangan menggeser batas selesai sesi di server. Maksimal 60 menit total per sesi dan paling lambat 60 menit setelah
            jendela ujian berakhir. Hanya Super Admin dan Admin yang dapat melakukan aksi ini.
          </p>
        </div>
      </SidePanel>

      {/* Buka kunci perangkat / reset sesi */}
      <SidePanel
        open={action !== null}
        onClose={() => setAction(null)}
        title={action ? ACTION_TEXT[action.kind].title : ""}
        subtitle={action && `${action.session.name} · ${action.session.participantNo}`}
        footer={
          action && (
            <>
              <AdminButton onClick={() => setAction(null)}>Batal</AdminButton>
              <AdminButton
                variant="primary"
                icon={action.kind === "unlock" ? "lock" : "refresh"}
                disabled={busy || actionReason.trim().length < REASON_MIN}
                onClick={() => void doAction()}
              >
                {busy ? "Memproses…" : ACTION_TEXT[action.kind].confirm}
              </AdminButton>
            </>
          )
        }
      >
        {action && (
          <div className="flex flex-col gap-4">
            <p className="text-sm">{ACTION_TEXT[action.kind].text}</p>
            <Field label="Alasan (wajib, tercatat di audit log)" hint={`Minimal ${REASON_MIN} karakter.`}>
              {(id) => (
                <TextArea
                  id={id}
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder={action.kind === "unlock" ? "mis. laptop peserta mati, lanjut di HP" : "mis. soal tidak tampil sejak awal karena gangguan server"}
                />
              )}
            </Field>
          </div>
        )}
      </SidePanel>
    </div>
  );
}

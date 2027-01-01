"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminButton, AdminStat, DataTable, SidePanel, StatusPill, useToast, type Column } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { useSessionUser } from "@/components/layout/session-user";
import { Icon } from "@/components/ui/icon";
import { Badge, Note } from "@/components/ui/primitives";
import { EventFilter, LoadError, ReasonDialog, apiFetch, errorMessage, fmtDateTime, fmtDuration, type Competition } from "../_hasil/shared";

type SubjectRow = {
  id: string;
  eventId: string;
  event: string;
  subject: string;
  level: string;
  status: string;
  packageStatus: string;
  windowStartAt: string;
  windowEndAt: string;
  windowClosed: boolean;
  registered: number;
  sessions: { inProgress: number; submitted: number; scored: number; void: number };
  package: { questions: number; annulled: number; maxPoints: number };
  stats: { average: number | null; highest: number | null; lowest: number | null; latestVersion: number | null; lastScoredAt: string | null };
  anomalies: { pending: number; stuck: number; stale: number; blank: number; violations: number };
  rankingPublished: boolean;
};
type Overview = { competitions: Competition[]; subjects: SubjectRow[] };
type SessionRow = {
  id: string;
  name: string;
  school: string;
  email: string;
  status: string;
  submitType: string | null;
  startedAt: string;
  submittedAt: string | null;
  violationCount: number;
  versions: number;
  result: null | { version: number; totalPoints: number; maxPoints: number; correct: number; wrong: number; blank: number; durationMs: number; scoredAt: string; job: string | null; stale: boolean };
};

const submitLabel: Record<string, string> = { MANUAL: "Dikirim peserta", AUTO: "Otomatis (waktu habis)", ADMIN: "Dikirim panitia" };
const anomalyTotal = (a: SubjectRow["anomalies"]) => a.pending + a.stuck + a.stale + a.blank + a.violations;

function AnomalyChips({ a }: { a: SubjectRow["anomalies"] }) {
  const items = [
    a.pending && { label: `${a.pending} belum dinilai`, tone: "red" as const },
    a.stale && { label: `${a.stale} perlu rescore`, tone: "red" as const },
    a.stuck && { label: `${a.stuck} macet`, tone: "amber" as const },
    a.violations && { label: `${a.violations} pelanggaran`, tone: "amber" as const },
    a.blank && { label: `${a.blank} tanpa jawaban`, tone: "gray" as const },
  ].filter(Boolean) as { label: string; tone: "red" | "amber" | "gray" }[];
  if (!items.length) return <span className="text-xs text-ink-muted">Tidak ada</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((i) => (
        <Badge key={i.label} tone={i.tone} className="font-semibold">
          {i.label}
        </Badge>
      ))}
    </span>
  );
}

export function ScoringManager() {
  const toast = useToast();
  const { role } = useSessionUser();
  const canAct = role === "SUPER_ADMIN" || role === "ADMIN";
  const [eventId, setEventId] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionsError, setSessionsError] = useState("");
  const [busy, setBusy] = useState<"" | "score" | "rescore">("");
  const [rescoreOpen, setRescoreOpen] = useState(false);

  const load = useCallback(async (id: string) => {
    try {
      setData(await apiFetch<Overview>(`/api/admin/scoring${id ? `?competitionId=${id}` : ""}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Data penilaian gagal dimuat."));
    }
  }, []);

  const loadSessions = useCallback(async (csId: string) => {
    try {
      const body = await apiFetch<{ sessions: SessionRow[] }>(`/api/admin/scoring?competitionSubjectId=${csId}`);
      setSessions(body.sessions);
      setSessionsError("");
    } catch (err) {
      setSessionsError(errorMessage(err, "Rincian sesi gagal dimuat."));
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(eventId), 0);
    return () => window.clearTimeout(t);
  }, [eventId, load]);

  const open = (row: SubjectRow) => {
    setOpenId(row.id);
    setSessions(null);
    void loadSessions(row.id);
  };

  const subjects = data?.subjects ?? [];
  const current = subjects.find((s) => s.id === openId) ?? null;
  const sum = (f: (s: SubjectRow) => number) => subjects.reduce((n, s) => n + f(s), 0);

  async function scoreNow(row: SubjectRow) {
    setBusy("score");
    try {
      const res = await apiFetch<{ scored: number }>("/api/admin/scoring", { method: "POST", body: { action: "score", competitionSubjectId: row.id } });
      toast(res.scored ? `${res.scored} sesi ${row.subject} berhasil dinilai.` : "Tidak ada sesi yang menunggu penilaian.", res.scored ? "success" : "info");
      await Promise.all([load(eventId), loadSessions(row.id)]);
    } catch (err) {
      toast(errorMessage(err, "Penilaian gagal."), "danger");
    } finally {
      setBusy("");
    }
  }

  async function rescore(row: SubjectRow, reason: string) {
    setBusy("rescore");
    try {
      const res = await apiFetch<{ rescored: number; needsNewRanking: boolean }>("/api/admin/scoring", {
        method: "POST",
        body: { action: "rescore", competitionSubjectId: row.id, reason },
      });
      setRescoreOpen(false);
      toast(
        res.needsNewRanking
          ? `${res.rescored} sesi dinilai ulang. Ranking sudah pernah terbit: hitung & publikasikan ranking baru.`
          : `${res.rescored} sesi dinilai ulang (versi penilaian baru).`,
        res.needsNewRanking ? "warning" : "success",
      );
      await Promise.all([load(eventId), loadSessions(row.id)]);
    } catch (err) {
      toast(errorMessage(err, "Penilaian ulang gagal."), "danger");
    } finally {
      setBusy("");
    }
  }

  const columns: Column<SubjectRow>[] = [
    {
      key: "subject",
      header: "Mapel",
      sortable: true,
      value: (r) => `${r.subject} ${r.level}`,
      render: (r) => (
        <span className="flex flex-col">
          <span className="font-semibold">
            {r.subject} <span className="font-normal text-ink-muted">· {r.level}</span>
          </span>
          <span className="text-xs text-ink-muted">{r.event}</span>
        </span>
      ),
    },
    {
      key: "window",
      header: "Jendela ujian",
      value: (r) => r.windowStartAt,
      sortValue: (r) => r.windowStartAt,
      sortable: true,
      secondary: true,
      render: (r) => (
        <span className="flex flex-col text-xs">
          <span>{fmtDateTime(r.windowStartAt)}</span>
          <span className="text-ink-muted">{r.windowClosed ? "Sudah ditutup" : `Tutup ${fmtDateTime(r.windowEndAt)}`}</span>
        </span>
      ),
    },
    { key: "registered", header: "Terdaftar", align: "right", sortable: true, value: (r) => r.registered, render: (r) => <span className="tabular">{r.registered}</span> },
    {
      key: "progress",
      header: "Dikirim / dinilai",
      value: (r) => r.sessions.scored,
      sortable: true,
      render: (r) => (
        <span className="flex flex-col text-xs">
          <span className="tabular text-sm font-semibold">
            {r.sessions.scored + r.sessions.submitted} / {r.sessions.scored}
          </span>
          <span className="text-ink-muted">
            {r.sessions.submitted ? `${r.sessions.submitted} menunggu` : "0 menunggu"}
            {r.sessions.inProgress ? ` · ${r.sessions.inProgress} mengerjakan` : ""}
          </span>
        </span>
      ),
    },
    {
      key: "avg",
      header: "Rata-rata",
      align: "right",
      secondary: true,
      value: (r) => r.stats.average ?? -1,
      sortable: true,
      render: (r) =>
        r.stats.average === null ? (
          <span className="text-ink-muted">-</span>
        ) : (
          <span className="tabular">
            {r.stats.average}
            <span className="text-xs text-ink-muted"> / {r.package.maxPoints}</span>
          </span>
        ),
    },
    { key: "anomalies", header: "Anomali", value: (r) => anomalyTotal(r.anomalies), sortable: true, render: (r) => <AnomalyChips a={r.anomalies} /> },
    {
      key: "ranking",
      header: "Ranking",
      value: (r) => (r.rankingPublished ? "Terbit" : "Belum"),
      render: (r) => (r.rankingPublished ? <StatusPill status="PUBLISHED" /> : <span className="text-xs text-ink-muted">Belum terbit</span>),
    },
  ];

  return (
    <>
      <PageHeader title="Manajemen Penilaian" subtitle="Nilai otomatis per sesi ujian: pantau, nilai sesi tertunda, dan nilai ulang setelah anulir soal" showBack={false} />

      <div className="flex flex-wrap items-center gap-2.5">
        <EventFilter competitions={data?.competitions ?? []} value={eventId} onChange={setEventId} />
        <AdminButton icon="refresh" onClick={() => void load(eventId)}>
          Muat ulang
        </AdminButton>
        <Link href="/admin/soal" className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-brand-blue-deep hover:bg-canvas">
          Anulir soal di Kelola Soal <Icon name="arrowUpRight" size={16} />
        </Link>
      </div>

      {error && <LoadError message={error} onRetry={() => void load(eventId)} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminStat label="Sesi dinilai" value={data ? sum((s) => s.sessions.scored) : "…"} icon="check" tone="green" />
        <AdminStat label="Menunggu penilaian" value={data ? sum((s) => s.sessions.submitted) : "…"} hint="Sudah dikirim, belum ada nilai" icon="clock" tone="amber" />
        <AdminStat label="Sedang mengerjakan" value={data ? sum((s) => s.sessions.inProgress) : "…"} icon="edit" tone="blue" />
        <AdminStat label="Anomali" value={data ? sum((s) => anomalyTotal(s.anomalies)) : "…"} hint="Lihat rincian per mapel" icon="warning" tone="red" />
      </div>

      {!canAct && <Note>Anda dapat melihat hasil penilaian. Menjalankan penilaian dan penilaian ulang hanya untuk Super Admin dan Panitia.</Note>}

      <DataTable
        rows={subjects}
        columns={columns}
        getKey={(r) => r.id}
        searchText={(r) => `${r.subject} ${r.level} ${r.event}`}
        searchPlaceholder="Cari mapel atau event…"
        filters={[
          { key: "level", label: "Jenjang", options: [...new Set(subjects.map((s) => s.level))].map((l) => ({ value: l, label: l })), get: (r) => r.level },
          { key: "state", label: "Status", options: [{ value: "pending", label: "Ada yang menunggu" }, { value: "anomaly", label: "Ada anomali" }, { value: "done", label: "Sudah dinilai" }], get: (r) => (r.sessions.submitted ? "pending" : anomalyTotal(r.anomalies) ? "anomaly" : r.sessions.scored ? "done" : "") },
        ]}
        emptyText={data ? "Belum ada jadwal mapel pada filter ini." : "Memuat…"}
        exportName="penilaian-per-mapel"
        onRowClick={open}
        rowActions={(r) => (
          <AdminButton
            variant="ghost"
            icon="eye"
            onClick={(e) => {
              e.stopPropagation();
              open(r);
            }}
          >
            Rincian
          </AdminButton>
        )}
      />

      <SidePanel
        open={!!current}
        onClose={() => setOpenId(null)}
        wide
        title={current ? `${current.subject} · ${current.level}` : ""}
        subtitle={current?.event}
        footer={
          current && canAct ? (
            <>
              <AdminButton icon="refresh" disabled={!!busy} onClick={() => setRescoreOpen(true)}>
                Rescore
              </AdminButton>
              <AdminButton variant="primary" icon="check" disabled={!!busy || current.sessions.submitted === 0} onClick={() => void scoreNow(current)}>
                {busy === "score" ? "Menilai…" : `Nilai sekarang${current.sessions.submitted ? ` (${current.sessions.submitted})` : ""}`}
              </AdminButton>
            </>
          ) : undefined
        }
      >
        {current && (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Dinilai", current.sessions.scored],
                ["Menunggu", current.sessions.submitted],
                ["Mengerjakan", current.sessions.inProgress],
                ["Soal dianulir", `${current.package.annulled} / ${current.package.questions}`],
                ["Poin maksimal", current.package.maxPoints],
                ["Tertinggi", current.stats.highest ?? "-"],
                ["Terendah", current.stats.lowest ?? "-"],
                ["Versi penilaian", current.stats.latestVersion ? `v${current.stats.latestVersion}` : "-"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-canvas p-3">
                  <dt className="text-xs text-ink-muted">{k}</dt>
                  <dd className="tabular text-lg font-semibold">{v}</dd>
                </div>
              ))}
            </dl>

            {current.anomalies.stale > 0 && (
              <Note tone="warning">
                {current.anomalies.stale} nilai dihitung dengan poin maksimal berbeda dari paket sekarang (ada soal yang baru dianulir). Jalankan <b>Rescore</b> lalu hitung ulang ranking.
              </Note>
            )}
            {current.anomalies.stuck > 0 && (
              <Note tone="warning">{current.anomalies.stuck} sesi masih berstatus mengerjakan padahal jendela ujian sudah tutup. Sesi ini dikirim otomatis oleh job; ranking belum bisa dihitung sebelum selesai.</Note>
            )}
            {current.rankingPublished && (
              <Note>Ranking mapel ini sudah dipublikasikan. Rescore membuat versi nilai baru; ranking baru perlu dihitung dan dipublikasikan di halaman Ranking.</Note>
            )}

            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Sesi peserta</h3>
                {current.stats.lastScoredAt && <span className="text-xs text-ink-muted">Dinilai terakhir {fmtDateTime(current.stats.lastScoredAt)}</span>}
              </div>
              {sessionsError && <LoadError message={sessionsError} onRetry={() => void loadSessions(current.id)} />}
              {!sessions && !sessionsError && <p className="text-sm text-ink-muted">Memuat sesi…</p>}
              {sessions && sessions.length === 0 && <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada peserta yang memulai ujian mapel ini.</p>}
              {sessions && sessions.length > 0 && (
                <div className="overflow-x-auto rounded-2xl border border-line-soft">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-canvas text-xs text-ink-muted">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Peserta</th>
                        <th className="px-3 py-2.5 font-medium">Status</th>
                        <th className="px-3 py-2.5 text-right font-medium">Nilai</th>
                        <th className="px-3 py-2.5 text-right font-medium">B / S / K</th>
                        <th className="px-3 py-2.5 text-right font-medium">Durasi</th>
                        <th className="px-3 py-2.5 font-medium">Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((s) => (
                        <tr key={s.id} className="border-t border-line-soft align-top">
                          <td className="px-3 py-2.5">
                            <span className="block font-medium">{s.name}</span>
                            <span className="block text-xs text-ink-muted">{s.school}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusPill status={s.status} />
                            {s.submitType && <span className="mt-1 block text-[11px] text-ink-muted">{submitLabel[s.submitType] ?? s.submitType}</span>}
                          </td>
                          <td className="tabular px-3 py-2.5 text-right">
                            {s.result ? (
                              <>
                                <span className="font-semibold">{s.result.totalPoints}</span>
                                {s.result.maxPoints > 0 && <span className="text-xs text-ink-muted"> / {s.result.maxPoints}</span>}
                                <span className="block text-[11px] text-ink-muted">v{s.result.version}</span>
                              </>
                            ) : (
                              <span className="text-ink-muted">-</span>
                            )}
                          </td>
                          <td className="tabular px-3 py-2.5 text-right text-xs">{s.result ? `${s.result.correct} / ${s.result.wrong} / ${s.result.blank}` : "-"}</td>
                          <td className="tabular px-3 py-2.5 text-right text-xs">{s.result ? fmtDuration(s.result.durationMs) : "-"}</td>
                          <td className="px-3 py-2.5 text-xs">
                            <span className="flex flex-wrap gap-1">
                              {s.result?.stale && <Badge tone="red">Perlu rescore</Badge>}
                              {s.violationCount > 0 && <Badge tone="amber">{s.violationCount}× pelanggaran</Badge>}
                              {s.result && s.result.correct + s.result.wrong === 0 && <Badge tone="gray">Tanpa jawaban</Badge>}
                              {s.status === "SUBMITTED" && <Badge tone="red">Belum dinilai</Badge>}
                            </span>
                            {s.submittedAt && <span className="mt-1 block text-[11px] text-ink-muted">Dikirim {fmtDateTime(s.submittedAt)}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-ink-muted">B / S / K = benar / salah / kosong. Salah dan kosong bernilai 0; soal dianulir tidak dihitung.</p>
            </section>
          </div>
        )}
      </SidePanel>

      {current && (
        <ReasonDialog
          open={rescoreOpen}
          onClose={() => setRescoreOpen(false)}
          title={`Rescore ${current.subject} · ${current.level}`}
          text={
            <>
              Semua sesi yang sudah dikirim ({current.sessions.scored + current.sessions.submitted}) dinilai ulang dengan kunci & status anulir soal terbaru. Nilai lama tetap tersimpan sebagai versi sebelumnya.
              {current.rankingPublished && " Ranking yang sudah terbit tidak berubah otomatis: hitung dan publikasikan ranking baru setelahnya."}
            </>
          }
          confirmLabel="Nilai ulang"
          busy={busy === "rescore"}
          onConfirm={(reason) => void rescore(current, reason)}
        />
      )}
    </>
  );
}

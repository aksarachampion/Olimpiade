"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminButton, AdminStat, DataTable, SidePanel, StatusPill, useToast, type Column } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, Note, cx } from "@/components/ui/primitives";
import type { MedalCategory } from "@/lib/medal";
import { RankingBoard } from "./ranking-board";
import { EventFilter, LoadError, MedalBadge, ReasonDialog, apiFetch, errorMessage, fmtDateTime, fmtDuration, type Competition } from "../_hasil/shared";

type RunSummary = {
  id: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "SUPERSEDED";
  participantCount: number;
  computedAt: string;
  computedBy: string;
  computedByMe: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  canPublish: boolean;
};
type SubjectRow = {
  id: string;
  eventId: string;
  event: string;
  subject: string;
  level: string;
  status: string;
  windowClosed: boolean;
  sessions: { scored: number; unfinished: number };
  outdated: boolean;
  runs: RunSummary[];
};
type Overview = { competitions: Competition[]; fourEyes: boolean; subjects: SubjectRow[] };
type PreviewRow = {
  id: string;
  position: number;
  rank: number;
  name: string;
  school: string;
  totalPoints: number;
  maxPoints: number;
  scoringVersion: number;
  durationMs: number;
  isTied: boolean;
  tieBreak: null | "DURATION" | "SESSION_ID";
  medal: MedalCategory | null;
  medalLabel: string;
};
type Preview = {
  run: RunSummary & { checksum: string; blockedByFourEyes: boolean };
  subject: { id: string; event: string; subject: string; level: string };
  fourEyes: boolean;
  cutoffs: { gold: number; silver: number; bronze: number; total: number };
  rows: PreviewRow[];
};

const runStatus: Record<RunSummary["status"], { label: string; pill: string }> = {
  DRAFT: { label: "Draf", pill: "DRAFT" },
  PUBLISHED: { label: "Terbit", pill: "ISSUED" },
  SUPERSEDED: { label: "Digantikan", pill: "ARCHIVED" },
};

const published = (s: SubjectRow) => s.runs.find((r) => r.status === "PUBLISHED") ?? null;
const draft = (s: SubjectRow) => s.runs.find((r) => r.status === "DRAFT") ?? null;

/** Alasan tombol "Hitung ranking" belum bisa dipakai. */
function computeBlocker(s: SubjectRow) {
  if (s.sessions.unfinished > 0) return `${s.sessions.unfinished} sesi belum selesai dinilai`;
  if (s.sessions.scored === 0) return "Belum ada sesi yang dinilai";
  return null;
}

export function RankingManager() {
  const toast = useToast();
  const [eventId, setEventId] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [busy, setBusy] = useState<"" | "compute" | "publish">("");
  const [publishOpen, setPublishOpen] = useState(false);

  const load = useCallback(async (id: string) => {
    try {
      setData(await apiFetch<Overview>(`/api/admin/ranking/overview${id ? `?competitionId=${id}` : ""}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Data ranking gagal dimuat."));
    }
  }, []);

  const loadPreview = useCallback(async (id: string) => {
    setPreview(null);
    try {
      setPreview(await apiFetch<Preview>(`/api/admin/ranking/runs/${id}`));
      setPreviewError("");
    } catch (err) {
      setPreviewError(errorMessage(err, "Pratinjau ranking gagal dimuat."));
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(eventId), 0);
    return () => window.clearTimeout(t);
  }, [eventId, load]);

  const subjects = data?.subjects ?? [];
  const current = subjects.find((s) => s.id === openId) ?? null;

  const open = (s: SubjectRow, preferRun?: string) => {
    setOpenId(s.id);
    const target = preferRun ?? s.runs[0]?.id ?? null;
    setRunId(target);
    setPreview(null);
    setPreviewError("");
    if (target) void loadPreview(target);
  };

  const selectRun = (id: string) => {
    setRunId(id);
    void loadPreview(id);
  };

  async function compute(s: SubjectRow) {
    setBusy("compute");
    try {
      const res = await apiFetch<{ run: { id: string; version: number; participantCount: number } }>("/api/admin/ranking", {
        method: "POST",
        body: { action: "compute", competitionSubjectId: s.id },
      });
      toast(`Ranking ${s.subject} v${res.run.version} dihitung (${res.run.participantCount} peserta). Periksa pratinjau sebelum dipublikasikan.`);
      await load(eventId);
      setOpenId(s.id);
      setRunId(res.run.id);
      void loadPreview(res.run.id);
    } catch (err) {
      toast(errorMessage(err, "Perhitungan ranking gagal."), "danger");
    } finally {
      setBusy("");
    }
  }

  async function publish(p: Preview, reason: string) {
    setBusy("publish");
    try {
      await apiFetch("/api/admin/ranking", { method: "POST", body: { action: "publish", rankingRunId: p.run.id, ...(reason ? { reason } : {}) } });
      setPublishOpen(false);
      toast(`Ranking ${p.subject.subject} v${p.run.version} dipublikasikan. Peserta menerima notifikasi.`);
      await Promise.all([load(eventId), loadPreview(p.run.id)]);
    } catch (err) {
      setPublishOpen(false);
      toast(errorMessage(err, "Publikasi ranking gagal."), "danger");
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
      key: "sessions",
      header: "Sesi dinilai",
      align: "right",
      sortable: true,
      value: (r) => r.sessions.scored,
      render: (r) => (
        <span className="flex flex-col items-end text-xs">
          <span className="tabular text-sm font-semibold">{r.sessions.scored}</span>
          {r.sessions.unfinished > 0 && <span className="text-warning">{r.sessions.unfinished} belum selesai</span>}
        </span>
      ),
    },
    {
      key: "latest",
      header: "Run terbaru",
      value: (r) => (r.runs[0] ? `v${r.runs[0].version} ${runStatus[r.runs[0].status].label}` : "-"),
      render: (r) => {
        const run = r.runs[0];
        if (!run) return <span className="text-xs text-ink-muted">Belum dihitung</span>;
        return (
          <span className="flex flex-col gap-1 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="font-semibold">v{run.version}</span>
              <StatusPill status={runStatus[run.status].pill} label={runStatus[run.status].label} />
            </span>
            <span className="text-ink-muted">
              {run.participantCount} peserta · {run.computedByMe ? "Anda" : run.computedBy} · {fmtDateTime(run.computedAt)}
            </span>
          </span>
        );
      },
    },
    {
      key: "published",
      header: "Terbit",
      value: (r) => (published(r) ? `v${published(r)!.version}` : "-"),
      render: (r) => {
        const p = published(r);
        return p ? (
          <span className="flex flex-col text-xs">
            <span className="font-semibold">v{p.version}</span>
            <span className="text-ink-muted">
              {p.publishedBy ?? "-"} · {fmtDateTime(p.publishedAt)}
            </span>
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Belum terbit</span>
        );
      },
    },
    {
      key: "flags",
      header: "Catatan",
      secondary: true,
      value: (r) => (r.outdated ? "Nilai berubah" : ""),
      render: (r) => {
        const d = draft(r);
        return (
          <span className="flex flex-wrap gap-1">
            {r.outdated && <Badge tone="amber">Nilai berubah, hitung ulang</Badge>}
            {d && !d.canPublish && <Badge tone="gray">Menunggu admin lain</Badge>}
            {d && d.canPublish && <Badge tone="blue">Siap dipublikasikan</Badge>}
          </span>
        );
      },
    },
  ];

  const pendingPublish = subjects.filter((s) => draft(s)).length;
  const canPublishCount = subjects.filter((s) => draft(s)?.canPublish).length;

  return (
    <>
      <PageHeader title="Manajemen Ranking" subtitle="Hitung peringkat per mata pelajaran, periksa pratinjau, lalu publikasikan" showBack={false} />

      <div className="flex flex-wrap items-center gap-2.5">
        <EventFilter competitions={data?.competitions ?? []} value={eventId} onChange={setEventId} />
        <AdminButton icon="refresh" onClick={() => void load(eventId)}>
          Muat ulang
        </AdminButton>
        <Link href="/admin/medali" className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-brand-blue-deep hover:bg-canvas">
          Distribusi medal <Icon name="arrowUpRight" size={16} />
        </Link>
      </div>

      {error && <LoadError message={error} onRetry={() => void load(eventId)} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminStat label="Mapel dengan nilai" value={data ? subjects.filter((s) => s.sessions.scored > 0).length : "…"} icon="check" tone="blue" />
        <AdminStat label="Draf menunggu publikasi" value={data ? pendingPublish : "…"} hint={data ? `${canPublishCount} bisa Anda publikasikan` : undefined} icon="clock" tone="amber" />
        <AdminStat label="Ranking terbit" value={data ? subjects.filter((s) => published(s)).length : "…"} icon="medal" tone="green" />
        <AdminStat label="Prinsip empat mata" value={data ? (data.fourEyes ? "Aktif" : "Nonaktif") : "…"} hint="Penghitung ≠ penerbit" icon="shield" tone="navy" />
      </div>

      <Note>
        Urutan: nilai tertinggi → durasi pengerjaan tercepat → urutan sesi (bila nilai & durasi sama persis). Medal per mapel: Gold 10% teratas, Silver sampai 30%, Bronze sampai 60%, sisanya Peserta Aktif.
        {data?.fourEyes && " Ranking yang Anda hitung harus dipublikasikan oleh admin lain."}
      </Note>

      <DataTable
        rows={subjects}
        columns={columns}
        getKey={(r) => r.id}
        searchText={(r) => `${r.subject} ${r.level} ${r.event}`}
        searchPlaceholder="Cari mapel atau event…"
        filters={[
          { key: "level", label: "Jenjang", options: [...new Set(subjects.map((s) => s.level))].map((l) => ({ value: l, label: l })), get: (r) => r.level },
          {
            key: "state",
            label: "Status",
            options: [
              { value: "none", label: "Belum dihitung" },
              { value: "draft", label: "Draf" },
              { value: "published", label: "Terbit" },
            ],
            get: (r) => (draft(r) ? "draft" : published(r) ? "published" : "none"),
          },
        ]}
        emptyText={data ? "Belum ada jadwal mapel pada filter ini." : "Memuat…"}
        onRowClick={(r) => open(r)}
        rowActions={(r) => {
          const blocker = computeBlocker(r);
          return (
            <span className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
              <AdminButton icon="refresh" disabled={!!busy || !!blocker} title={blocker ?? "Hitung ranking baru dari nilai terkini"} onClick={() => void compute(r)}>
                {busy === "compute" ? "Menghitung…" : "Hitung"}
              </AdminButton>
              <AdminButton variant="ghost" icon="eye" disabled={r.runs.length === 0} onClick={() => open(r)}>
                Lihat
              </AdminButton>
            </span>
          );
        }}
      />

      <RankingBoard subjects={subjects} />

      <SidePanel
        open={!!current}
        onClose={() => setOpenId(null)}
        wide
        title={current ? `Ranking ${current.subject} · ${current.level}` : ""}
        subtitle={current?.event}
        footer={
          current ? (
            <>
              <AdminButton icon="refresh" disabled={!!busy || !!computeBlocker(current)} title={computeBlocker(current) ?? undefined} onClick={() => void compute(current)}>
                {busy === "compute" ? "Menghitung…" : "Hitung ranking"}
              </AdminButton>
              {preview && preview.run.status === "DRAFT" && (
                <AdminButton variant="primary" icon="send" disabled={!!busy || !preview.run.canPublish} onClick={() => setPublishOpen(true)}>
                  Publikasikan v{preview.run.version}
                </AdminButton>
              )}
            </>
          ) : undefined
        }
      >
        {current && (
          <div className="flex flex-col gap-5">
            {computeBlocker(current) && <Note tone="warning">Ranking belum bisa dihitung: {computeBlocker(current)}.</Note>}
            {current.outdated && <Note tone="warning">Ada nilai yang berubah (rescore) setelah run terbaru dihitung. Hitung ranking baru agar memakai nilai terkini.</Note>}

            {current.runs.length === 0 ? (
              <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada run ranking untuk mapel ini.</p>
            ) : (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Riwayat run</h3>
                <div className="flex flex-col gap-1.5">
                  {current.runs.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => selectRun(r.id)}
                      className={cx(
                        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-4 py-2.5 text-left text-sm transition",
                        r.id === runId ? "border-brand-blue bg-brand-blue-soft/60" : "border-line-soft hover:bg-canvas",
                      )}
                    >
                      <span className="font-semibold">v{r.version}</span>
                      <StatusPill status={runStatus[r.status].pill} label={runStatus[r.status].label} />
                      <span className="text-xs text-ink-muted">
                        {r.participantCount} peserta · dihitung {r.computedByMe ? "Anda" : r.computedBy}, {fmtDateTime(r.computedAt)}
                        {r.publishedAt && ` · terbit oleh ${r.publishedBy ?? "-"}, ${fmtDateTime(r.publishedAt)}`}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {previewError && runId && <LoadError message={previewError} onRetry={() => void loadPreview(runId)} />}
            {runId && !preview && !previewError && <p className="text-sm text-ink-muted">Memuat pratinjau…</p>}
            {preview && (
              <section className="flex flex-col gap-3">
                {preview.run.blockedByFourEyes && (
                  <Note tone="warning">
                    <b>Harus dipublikasikan oleh admin lain.</b> Run ini Anda hitung sendiri; prinsip empat mata mewajibkan staf lain memeriksa dan mempublikasikannya.
                  </Note>
                )}
                {preview.run.status === "SUPERSEDED" && <Note>Run ini sudah digantikan oleh publikasi yang lebih baru dan hanya disimpan untuk audit.</Note>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ["Gold", `1–${preview.cutoffs.gold}`],
                    ["Silver", preview.cutoffs.silver > preview.cutoffs.gold ? `${preview.cutoffs.gold + 1}–${preview.cutoffs.silver}` : "-"],
                    ["Bronze", preview.cutoffs.bronze > preview.cutoffs.silver ? `${preview.cutoffs.silver + 1}–${preview.cutoffs.bronze}` : "-"],
                    ["Peserta Aktif", preview.cutoffs.total > preview.cutoffs.bronze ? `${preview.cutoffs.bronze + 1}–${preview.cutoffs.total}` : "-"],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-2xl bg-canvas p-3">
                      <span className="block text-xs text-ink-muted">{k} (posisi)</span>
                      <span className="tabular font-semibold">{v}</span>
                    </div>
                  ))}
                </div>
                <div className="overflow-x-auto rounded-2xl border border-line-soft">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead className="bg-canvas text-xs text-ink-muted">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">#</th>
                        <th className="px-3 py-2.5 font-medium">Peserta</th>
                        <th className="px-3 py-2.5 text-right font-medium">Nilai</th>
                        <th className="px-3 py-2.5 text-right font-medium">Durasi</th>
                        <th className="px-3 py-2.5 font-medium">Medal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.id} className="border-t border-line-soft align-top">
                          <td className="tabular px-3 py-2.5 font-semibold">
                            {r.rank}
                            {r.isTied && <span className="ml-1 text-[11px] font-normal text-warning">seri</span>}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="block font-medium">{r.name}</span>
                            <span className="block text-xs text-ink-muted">{r.school}</span>
                            {r.tieBreak && (
                              <span className="mt-0.5 block text-[11px] text-ink-muted">
                                Nilai sama dengan posisi {r.position - 1}; di bawahnya karena {r.tieBreak === "DURATION" ? "durasi pengerjaan lebih lama" : "nilai & durasi sama persis (diurutkan per sesi)"}
                              </span>
                            )}
                          </td>
                          <td className="tabular px-3 py-2.5 text-right">
                            <span className="font-semibold">{r.totalPoints}</span>
                            {r.maxPoints > 0 && <span className="text-xs text-ink-muted"> / {r.maxPoints}</span>}
                          </td>
                          <td className="tabular px-3 py-2.5 text-right text-xs">{fmtDuration(r.durationMs)}</td>
                          <td className="px-3 py-2.5">
                            <MedalBadge medal={r.medal} label={r.medalLabel} />
                          </td>
                        </tr>
                      ))}
                      {preview.rows.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-ink-muted">
                            Run ini tidak berisi peserta.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] break-all text-ink-muted">Checksum run: {preview.run.checksum}</p>
                {preview.run.status === "PUBLISHED" && (
                  <Link href="/admin/sertifikat" className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-brand-blue-deep hover:underline">
                    Lanjut terbitkan sertifikat <Icon name="arrowRight" size={16} />
                  </Link>
                )}
              </section>
            )}
          </div>
        )}
      </SidePanel>

      {preview && (
        <ReasonDialog
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          title={`Publikasikan ranking ${preview.subject.subject} v${preview.run.version}`}
          text={
            <>
              {preview.rows.length} peserta akan melihat peringkat & medal di halaman Hasil dan Leaderboard serta menerima notifikasi.
              {current && published(current) && ` Ranking terbit sebelumnya (v${published(current)!.version}) akan ditandai digantikan.`}
            </>
          }
          confirmLabel="Publikasikan"
          optional
          busy={busy === "publish"}
          onConfirm={(reason) => void publish(preview, reason)}
        />
      )}
    </>
  );
}

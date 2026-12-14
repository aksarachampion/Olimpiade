"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminButton, AdminStat, DataTable, RowAction, SidePanel, StatusPill, useToast, type Column } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, Card, Note } from "@/components/ui/primitives";
import type { MedalCategory } from "@/lib/medal";
import { EventFilter, LoadError, MedalBadge, ReasonDialog, apiFetch, errorMessage, fmtDateTime, type Competition } from "../_hasil/shared";

type Template = { id: string; competitionId: string; type: "WINNER" | "PARTICIPATION"; name: string; backgroundFileKey: string; isActive: boolean; updatedAt: string };
type SubjectRow = {
  id: string;
  eventId: string;
  event: string;
  subject: string;
  level: string;
  publishedRun: null | { id: string; version: number; participantCount: number; publishedAt: string | null };
  counts: { eligible: number; issued: number; pending: number; revoked: number; missing: number; fromOldRun: number };
  hasParticipationTemplate: boolean;
};
type Overview = { competitions: Competition[]; templates: Template[]; subjects: SubjectRow[] };
type CertRow = {
  id: string;
  number: string;
  verificationCode: string;
  status: "PENDING" | "ISSUED" | "FAILED" | "REVOKED";
  type: "WINNER" | "PARTICIPATION";
  name: string;
  school: string;
  email: string;
  template: string;
  rank: number | null;
  medal: MedalCategory | null;
  medalLabel: string;
  runVersion: number | null;
  fromOldRun: boolean;
  issuedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  downloadCount: number;
};

const typeLabel = { WINNER: "Pemenang", PARTICIPATION: "Partisipasi" } as const;
const verifyHref = (code: string) => `/verifikasi-sertifikat?kode=${encodeURIComponent(code)}`;

function issueBlocker(s: SubjectRow) {
  if (!s.publishedRun) return "Ranking mapel ini belum dipublikasikan";
  if (!s.hasParticipationTemplate) return "Event belum punya template sertifikat Partisipasi yang aktif";
  if (s.counts.missing === 0) return "Semua peserta sudah punya sertifikat aktif";
  return null;
}

export function CertificateManager() {
  const toast = useToast();
  const [eventId, setEventId] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [certs, setCerts] = useState<CertRow[] | null>(null);
  const [certsError, setCertsError] = useState("");
  const [busy, setBusy] = useState<"" | "issue" | "revoke">("");
  const [revokeFor, setRevokeFor] = useState<CertRow | null>(null);

  const load = useCallback(async (id: string) => {
    try {
      setData(await apiFetch<Overview>(`/api/admin/certificates${id ? `?competitionId=${id}` : ""}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Data sertifikat gagal dimuat."));
    }
  }, []);

  const loadCerts = useCallback(async (csId: string) => {
    try {
      const body = await apiFetch<{ certificates: CertRow[] }>(`/api/admin/certificates?competitionSubjectId=${csId}`);
      setCerts(body.certificates);
      setCertsError("");
    } catch (err) {
      setCertsError(errorMessage(err, "Daftar sertifikat gagal dimuat."));
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(eventId), 0);
    return () => window.clearTimeout(t);
  }, [eventId, load]);

  const subjects = data?.subjects ?? [];
  const current = subjects.find((s) => s.id === openId) ?? null;
  const sum = (f: (s: SubjectRow) => number) => subjects.reduce((n, s) => n + f(s), 0);

  const open = (s: SubjectRow) => {
    setOpenId(s.id);
    setCerts(null);
    setCertsError("");
    void loadCerts(s.id);
  };

  async function issue(s: SubjectRow) {
    setBusy("issue");
    try {
      const res = await apiFetch<{ issued: number; skippedActive: number }>("/api/admin/ranking", { method: "POST", body: { action: "issue", competitionSubjectId: s.id } });
      toast(
        res.issued ? `${res.issued} sertifikat ${s.subject} diterbitkan${res.skippedActive ? ` (${res.skippedActive} sudah punya sertifikat aktif)` : ""}.` : "Tidak ada sertifikat baru: semua peserta sudah punya sertifikat aktif.",
        res.issued ? "success" : "info",
      );
      await load(eventId);
      if (openId === s.id) await loadCerts(s.id);
    } catch (err) {
      toast(errorMessage(err, "Penerbitan sertifikat gagal."), "danger");
    } finally {
      setBusy("");
    }
  }

  async function revoke(c: CertRow, reason: string) {
    setBusy("revoke");
    try {
      await apiFetch(`/api/admin/certificates/${c.id}/revoke`, { method: "POST", body: { reason } });
      setRevokeFor(null);
      toast(`Sertifikat ${c.number} dicabut. Terbitkan pengganti bila diperlukan.`, "warning");
      await load(eventId);
      if (openId) await loadCerts(openId);
    } catch (err) {
      toast(errorMessage(err, "Pencabutan gagal."), "danger");
    } finally {
      setBusy("");
    }
  }

  const templatesFor = (competitionId: string) => (data?.templates ?? []).filter((t) => t.competitionId === competitionId);
  const eventsShown = eventId ? (data?.competitions ?? []).filter((c) => c.id === eventId) : (data?.competitions ?? []).filter((c) => subjects.some((s) => s.eventId === c.id));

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
      key: "run",
      header: "Ranking terbit",
      value: (r) => (r.publishedRun ? `v${r.publishedRun.version}` : "-"),
      render: (r) =>
        r.publishedRun ? (
          <span className="flex flex-col text-xs">
            <span className="font-semibold">
              v{r.publishedRun.version} · {r.publishedRun.participantCount} peserta
            </span>
            <span className="text-ink-muted">{fmtDateTime(r.publishedRun.publishedAt)}</span>
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Belum terbit</span>
        ),
    },
    { key: "issued", header: "Terbit", align: "right", sortable: true, value: (r) => r.counts.issued, render: (r) => <span className="tabular font-semibold">{r.counts.issued}</span> },
    {
      key: "missing",
      header: "Belum terbit",
      align: "right",
      sortable: true,
      value: (r) => r.counts.missing,
      render: (r) => <span className={r.counts.missing && r.publishedRun ? "tabular font-semibold text-warning" : "tabular text-ink-muted"}>{r.publishedRun ? r.counts.missing : "-"}</span>,
    },
    { key: "revoked", header: "Dicabut", align: "right", secondary: true, value: (r) => r.counts.revoked, render: (r) => <span className="tabular">{r.counts.revoked}</span> },
    {
      key: "flags",
      header: "Catatan",
      secondary: true,
      value: (r) => (r.counts.fromOldRun ? "Dari ranking lama" : ""),
      render: (r) => (
        <span className="flex flex-wrap gap-1">
          {r.counts.fromOldRun > 0 && <Badge tone="amber">{r.counts.fromOldRun} dari ranking lama</Badge>}
          {!r.hasParticipationTemplate && <Badge tone="red">Template belum ada</Badge>}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Manajemen Sertifikat" subtitle="Terbitkan sertifikat per mapel dari ranking yang sudah dipublikasikan, cabut bila perlu" showBack={false} />

      <div className="flex flex-wrap items-center gap-2.5">
        <EventFilter competitions={data?.competitions ?? []} value={eventId} onChange={setEventId} />
        <AdminButton icon="refresh" onClick={() => void load(eventId)}>
          Muat ulang
        </AdminButton>
        <Link href="/verifikasi-sertifikat" target="_blank" className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-brand-blue-deep hover:bg-canvas">
          Halaman verifikasi publik <Icon name="arrowUpRight" size={16} />
        </Link>
      </div>

      {error && <LoadError message={error} onRetry={() => void load(eventId)} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminStat label="Sertifikat terbit" value={data ? sum((s) => s.counts.issued) : "…"} icon="card" tone="green" />
        <AdminStat label="Belum diterbitkan" value={data ? sum((s) => (s.publishedRun ? s.counts.missing : 0)) : "…"} hint="Peserta ranking terbit tanpa sertifikat aktif" icon="clock" tone="amber" />
        <AdminStat label="Dicabut" value={data ? sum((s) => s.counts.revoked) : "…"} icon="warning" tone="red" />
        <AdminStat label="Mapel ranking terbit" value={data ? subjects.filter((s) => s.publishedRun).length : "…"} icon="medal" tone="blue" />
      </div>

      <DataTable
        rows={subjects}
        columns={columns}
        getKey={(r) => r.id}
        searchText={(r) => `${r.subject} ${r.level} ${r.event}`}
        searchPlaceholder="Cari mapel atau event…"
        emptyText={data ? "Belum ada mapel yang punya ranking. Hitung & publikasikan ranking dulu di halaman Ranking." : "Memuat…"}
        onRowClick={open}
        rowActions={(r) => {
          const blocker = issueBlocker(r);
          return (
            <span className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
              <AdminButton variant="primary" icon="send" disabled={!!busy || !!blocker} title={blocker ?? "Terbitkan sertifikat untuk peserta yang belum punya"} onClick={() => void issue(r)}>
                {busy === "issue" ? "Menerbitkan…" : "Terbitkan"}
              </AdminButton>
              <AdminButton variant="ghost" icon="eye" onClick={() => open(r)}>
                Lihat
              </AdminButton>
            </span>
          );
        }}
      />

      {data && eventsShown.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Template sertifikat</h2>
          <p className="-mt-2 text-sm text-ink-muted">Hanya dibaca. Template Pemenang dipakai untuk Gold/Silver/Bronze, Partisipasi untuk Peserta Aktif (dan cadangan bila template Pemenang tidak ada).</p>
          <div className="grid gap-3 md:grid-cols-2">
            {eventsShown.map((c) => {
              const list = templatesFor(c.id);
              return (
                <Card key={c.id} className="flex flex-col gap-3">
                  <span className="font-semibold">{c.name}</span>
                  {list.length === 0 ? (
                    <Note tone="warning">Belum ada template. Sertifikat tidak bisa diterbitkan sampai template Partisipasi dibuat.</Note>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {list.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-canvas px-4 py-2.5 text-sm">
                          <span className="flex flex-col">
                            <span className="font-medium">{t.name}</span>
                            <span className="text-xs text-ink-muted">
                              {typeLabel[t.type]} · {t.backgroundFileKey}
                            </span>
                          </span>
                          <StatusPill status={t.isActive ? "ACTIVE" : "INACTIVE"} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <SidePanel
        open={!!current}
        onClose={() => setOpenId(null)}
        wide
        title={current ? `Sertifikat ${current.subject} · ${current.level}` : ""}
        subtitle={current?.event}
        footer={
          current ? (
            <AdminButton variant="primary" icon="send" disabled={!!busy || !!issueBlocker(current)} title={issueBlocker(current) ?? undefined} onClick={() => void issue(current)}>
              {busy === "issue" ? "Menerbitkan…" : current.counts.missing ? `Terbitkan ${current.counts.missing} sertifikat` : "Terbitkan sertifikat"}
            </AdminButton>
          ) : undefined
        }
      >
        {current && (
          <div className="flex flex-col gap-4">
            {issueBlocker(current) && current.counts.missing !== 0 && <Note tone="warning">{issueBlocker(current)}.</Note>}
            {current.counts.fromOldRun > 0 && (
              <Note tone="warning">
                {current.counts.fromOldRun} sertifikat aktif berasal dari ranking lama. Bila medal berubah, cabut sertifikat tersebut lalu klik Terbitkan untuk membuat pengganti dari ranking terbit sekarang.
              </Note>
            )}
            <Note>Pencabutan wajib alasan. Setelah dicabut, peserta tanpa sertifikat aktif muncul di &quot;Belum terbit&quot; dan bisa diterbitkan ulang dengan tombol Terbitkan.</Note>
            {certsError && <LoadError message={certsError} onRetry={() => void loadCerts(current.id)} />}
            {!certs && !certsError && <p className="text-sm text-ink-muted">Memuat sertifikat…</p>}
            {certs && certs.length === 0 && <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada sertifikat untuk mapel ini.</p>}
            {certs && certs.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-line-soft">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-canvas text-xs text-ink-muted">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Nomor</th>
                      <th className="px-3 py-2.5 font-medium">Penerima</th>
                      <th className="px-3 py-2.5 font-medium">Medal</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map((c) => (
                      <tr key={c.id} className="border-t border-line-soft align-top">
                        <td className="px-3 py-2.5">
                          <span className="tabular block text-xs font-semibold">{c.number}</span>
                          <span className="block text-[11px] text-ink-muted">
                            {typeLabel[c.type]} · {fmtDateTime(c.issuedAt)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="block font-medium">{c.name}</span>
                          <span className="block text-xs text-ink-muted">{c.school}</span>
                          <span className="block text-[11px] text-ink-muted">{c.email}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <MedalBadge medal={c.medal} label={c.medalLabel} />
                          <span className="mt-1 block text-[11px] text-ink-muted">
                            {c.rank ? `Peringkat ${c.rank}` : ""}
                            {c.runVersion ? ` · ranking v${c.runVersion}` : ""}
                          </span>
                          {c.fromOldRun && c.status !== "REVOKED" && <Badge tone="amber" className="mt-1">Ranking lama</Badge>}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusPill status={c.status} />
                          {c.status === "REVOKED" && c.revokedReason && <span className="mt-1 block max-w-[220px] text-[11px] text-ink-muted">{c.revokedReason}</span>}
                          {c.status === "ISSUED" && <span className="mt-1 block text-[11px] text-ink-muted">{c.downloadCount}× diunduh</span>}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="flex justify-end gap-1">
                            <a
                              href={verifyHref(c.verificationCode)}
                              target="_blank"
                              rel="noopener"
                              aria-label={`Buka verifikasi ${c.number}`}
                              title="Buka halaman verifikasi publik"
                              className="flex size-10 items-center justify-center rounded-full text-ink-muted transition hover:bg-canvas hover:text-ink"
                            >
                              <Icon name="qr" size={18} />
                            </a>
                            {c.status !== "REVOKED" && <RowAction icon="trash" tone="danger" label={`Cabut ${c.number}`} onClick={() => setRevokeFor(c)} />}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </SidePanel>

      {revokeFor && (
        <ReasonDialog
          open
          onClose={() => setRevokeFor(null)}
          title={`Cabut sertifikat ${revokeFor.number}`}
          text={
            <>
              Sertifikat milik <b>{revokeFor.name}</b> tidak lagi berlaku dan halaman verifikasi akan menampilkan status dicabut beserta alasannya. Peserta tidak bisa mengunduhnya lagi.
            </>
          }
          confirmLabel="Cabut sertifikat"
          danger
          busy={busy === "revoke"}
          onConfirm={(reason) => void revoke(revokeFor, reason)}
        />
      )}
    </>
  );
}

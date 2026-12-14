"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AdminButton,
  AdminStat,
  DataTable,
  Field,
  RowAction,
  Segmented,
  SelectInput,
  SidePanel,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Note, cx } from "@/components/ui/primitives";

/** Baris dari GET /api/admin/audit (id BigInt dikirim sebagai string). */
type AuditRow = {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeData: unknown;
  afterData: unknown;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  actor: { name: string; email: string } | null;
};
type AuditPage = { total: number; page: number; pageSize: number; rows: AuditRow[] };

const HOUR = 3600_000;
type Range = "24h" | "7d" | "30d" | "all";
const RANGE_MS: Record<Range, number | null> = { "24h": 24 * HOUR, "7d": 7 * 24 * HOUR, "30d": 30 * 24 * HOUR, all: null };
const PAGE_SIZE = 100;

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Panitia",
  EXAMINER: "Examiner",
  PARTICIPANT: "Peserta",
  SYSTEM: "Sistem",
};

const ENTITY_LABEL: Record<string, string> = {
  announcements: "Pengumuman",
  calendar_agendas: "Agenda kalender",
  certificates: "Sertifikat",
  competition_subjects: "Mapel event",
  competitions: "Event",
  education_levels: "Jenjang",
  exam_sessions: "Sesi ujian",
  loyalty_transactions: "Poin loyalti",
  merchandise_products: "Merchandise",
  payment_expiry_cases: "Kasus kedaluwarsa",
  payments: "Pembayaran",
  questions: "Soal",
  ranking_runs: "Ranking",
  registration_requirement_submissions: "Bukti syarat",
  registrations: "Pendaftaran",
  settings: "Pengaturan",
  subjects: "Mata pelajaran",
  user: "Akun pengguna",
  users: "Pengguna",
  vip_early_benefits: "Benefit VIP",
};

const ACTION_DOMAINS = [
  "ANNOUNCEMENT", "CALENDAR", "CERTIFICATE", "COMPETITION", "COMPETITION_SUBJECT", "EXAM", "KISI", "LEVEL", "LOYALTY",
  "MERCH", "NOTIFICATION", "PACKAGE", "PAYMENT", "POLICY", "QUESTION", "RANKING", "REGISTRATION", "REGISTRATION_EVIDENCE", "REPORT", "SCORING",
  "SCORING_RULES", "SETTING", "SUBJECT", "USER", "VIP",
];

const actorName = (e: AuditRow) => e.actor?.name ?? (e.actorUserId ? "Pengguna terhapus" : "Sistem");
const roleLabel = (r: string | null) => (r ? (ROLE_LABEL[r] ?? r) : "Sistem");
const entityLabel = (t: string) => ENTITY_LABEL[t] ?? t;
const fmtVal = (v: unknown) => (v === undefined ? "—" : JSON.stringify(v));
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function DiffView({ before, after }: { before: unknown; after: unknown }) {
  if ((before != null && !isRecord(before)) || (after != null && !isRecord(after))) {
    return (
      <pre className="overflow-x-auto rounded-2xl bg-canvas p-4 text-[11px] leading-relaxed">
        {JSON.stringify({ before, after }, null, 2)}
      </pre>
    );
  }
  const b = (before ?? null) as Record<string, unknown> | null;
  const a = (after ?? null) as Record<string, unknown> | null;
  const keys = Array.from(new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})]));
  if (!keys.length) return <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Tidak ada data sebelum/sesudah yang dicatat.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line-soft">
      <table className="w-full min-w-[480px] border-separate border-spacing-0 font-mono text-xs">
        <thead>
          <tr className="bg-canvas text-left font-sans text-ink-muted">
            <th scope="col" className="px-3 py-2.5 font-medium">Field</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Sebelum</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Sesudah</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const bv = b?.[k];
            const av = a?.[k];
            const changed = JSON.stringify(bv) !== JSON.stringify(av);
            return (
              <tr key={k}>
                <th scope="row" className="border-t border-line-soft px-3 py-2 text-left font-medium">{k}</th>
                <td className={cx("border-t border-line-soft px-3 py-2 break-all", changed && b ? "bg-danger-soft/60 text-danger" : "text-ink-muted")}>
                  {b ? fmtVal(bv) : "—"}
                </td>
                <td className={cx("border-t border-line-soft px-3 py-2 break-all", changed && a ? "bg-success-soft/70 text-success" : "text-ink-muted")}>
                  {a ? fmtVal(av) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AuditClient() {
  const toast = useToast();
  const [range, setRange] = useState<Range>("7d");
  const [domain, setDomain] = useState("");
  const [entityType, setEntityType] = useState("");
  const [entityFocus, setEntityFocus] = useState<{ type: string; id: string } | null>(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    const ms = RANGE_MS[range];
    if (ms && !entityFocus) qs.set("from", new Date(Date.now() - ms).toISOString());
    if (domain && !entityFocus) qs.set("action", `${domain}.`);
    if (entityFocus) {
      qs.set("entityType", entityFocus.type);
      qs.set("entityId", entityFocus.id);
    } else if (entityType) qs.set("entityType", entityType);
    try {
      setData(await adminFetch<AuditPage>(`/api/admin/audit?${qs}`));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [page, range, domain, entityType, entityFocus]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data dari server saat filter berubah
    void load();
  }, [load]);

  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const detail = rows.find((e) => e.id === detailId) ?? null;
  const actors = new Set(rows.map(actorName)).size;
  const withReason = rows.filter((e) => e.reason).length;
  const resetPage = <V,>(fn: (v: V) => void) => (v: V) => {
    fn(v);
    setPage(1);
  };

  const copyJson = async (e: AuditRow) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(e, null, 2));
      toast(`JSON entri #${e.id} disalin ke clipboard`);
    } catch {
      toast("Clipboard tidak tersedia di browser ini", "warning");
    }
  };

  const columns: Column<AuditRow>[] = [
    {
      key: "at",
      header: "Waktu",
      sortable: true,
      sortValue: (e) => Date.parse(e.createdAt),
      value: (e) => fmtDate(e.createdAt, true),
      render: (e) => (
        <span className="flex flex-col">
          <span className="tabular whitespace-nowrap">{fmtDate(e.createdAt, true)}</span>
          <span className="text-xs text-ink-muted">#{e.id}</span>
        </span>
      ),
    },
    {
      key: "actor",
      header: "Aktor",
      sortable: true,
      value: (e) => actorName(e),
      render: (e) => (
        <span className="flex flex-col">
          <span className="font-medium">{actorName(e)}</span>
          <span className="text-xs text-ink-muted">{roleLabel(e.actorRole)}</span>
        </span>
      ),
    },
    {
      key: "action",
      header: "Aksi",
      sortable: true,
      value: (e) => e.action,
      render: (e) => <code className="rounded-md bg-canvas px-1.5 py-0.5 text-[11px] text-ink">{e.action}</code>,
    },
    {
      key: "entity",
      header: "Entitas",
      sortable: true,
      value: (e) => `${entityLabel(e.entityType)} ${e.entityId}`,
      render: (e) => (
        <span className="flex flex-col">
          <span>{entityLabel(e.entityType)}</span>
          <span className="max-w-[220px] truncate font-mono text-[11px] text-ink-muted">{e.entityId}</span>
        </span>
      ),
    },
    {
      key: "reason",
      header: "Alasan",
      secondary: true,
      value: (e) => e.reason ?? "",
      render: (e) => <span className={cx("line-clamp-2 max-w-[220px] text-xs", !e.reason && "text-ink-muted")}>{e.reason ?? "—"}</span>,
    },
    { key: "ip", header: "IP", secondary: true, value: (e) => e.ipAddress ?? "", render: (e) => <span className="font-mono text-xs">{e.ipAddress ?? "—"}</span> },
  ];

  return (
    <>
      <PageHeader title="Audit Log" subtitle="Jejak perubahan penting: siapa, melakukan apa, pada entitas mana, kapan, dan dari mana." showBack={false}>
        <AdminButton variant="primary" icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan audit" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStat label="Entri sesuai filter" value={loading && !data ? "…" : total.toLocaleString("id-ID")} hint={entityFocus ? "Riwayat satu entitas" : "Pada rentang terpilih"} icon="clipboard" tone="blue" />
        <AdminStat label="Aktor unik" value={rows.length ? actors : "—"} hint={`Di halaman ini (${rows.length} entri)`} icon="user" tone="navy" />
        <AdminStat label="Entri dengan alasan" value={rows.length ? withReason : "—"} hint="Di halaman ini" icon="warning" tone="amber" />
      </section>

      <Note>
        <span className="inline-flex items-start gap-2">
          <Icon name="lock" size={16} className="mt-0.5 flex-none" />
          Audit log hanya bisa ditambah: aplikasi tidak menyediakan fungsi ubah atau hapus entri. Ekspor berisi data pribadi; simpan dengan aman.
        </span>
      </Note>

      <div className="flex flex-col gap-4">
        {entityFocus ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEntityFocus(null);
                setPage(1);
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-navy px-4 text-sm text-white"
            >
              {entityLabel(entityFocus.type)}: <span className="max-w-[260px] truncate font-mono">{entityFocus.id}</span>
              <Icon name="close" size={16} />
              <span className="sr-only">Hapus filter entitas</span>
            </button>
            <span className="text-xs text-ink-muted">Menampilkan seluruh riwayat entitas ini (semua waktu).</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Segmented
              id="audit-range"
              label="Rentang waktu"
              value={range}
              onChange={resetPage(setRange)}
              options={[
                { value: "24h", label: "24 jam" },
                { value: "7d", label: "7 hari" },
                { value: "30d", label: "30 hari" },
                { value: "all", label: "Semua" },
              ]}
            />
            <div className="w-full sm:w-52">
              <Field label="Kelompok aksi">
                {(id) => (
                  <SelectInput
                    id={id}
                    value={domain}
                    onChange={(e) => resetPage(setDomain)(e.target.value)}
                    options={[{ value: "", label: "Semua aksi" }, ...ACTION_DOMAINS.map((d) => ({ value: d, label: d }))]}
                  />
                )}
              </Field>
            </div>
            <div className="w-full sm:w-52">
              <Field label="Jenis entitas">
                {(id) => (
                  <SelectInput
                    id={id}
                    value={entityType}
                    onChange={(e) => resetPage(setEntityType)(e.target.value)}
                    options={[
                      { value: "", label: "Semua entitas" },
                      ...Object.entries(ENTITY_LABEL)
                        .sort((x, y) => x[1].localeCompare(y[1], "id"))
                        .map(([value, label]) => ({ value, label })),
                    ]}
                  />
                )}
              </Field>
            </div>
          </div>
        )}

        {error ? (
          <Note tone="warning">
            Gagal memuat audit log: {error}{" "}
            <button type="button" className="font-semibold underline" onClick={() => void load()}>
              Coba lagi
            </button>
          </Note>
        ) : (
          <DataTable
            rows={rows}
            columns={columns}
            getKey={(e) => e.id}
            searchText={(e) => `${e.id} ${actorName(e)} ${e.actor?.email ?? ""} ${e.action} ${e.entityId} ${e.ipAddress ?? ""} ${e.reason ?? ""}`}
            searchPlaceholder="Cari di halaman ini: aktor, aksi, ID entitas, IP…"
            pageSize={20}
            emptyText={loading ? "Memuat audit log…" : "Belum ada entri audit sesuai filter"}
            rowActions={(e) => <RowAction icon="eye" label={`Detail entri ${e.id}`} onClick={() => setDetailId(e.id)} />}
            onRowClick={(e) => setDetailId(e.id)}
            exportName="audit-log"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>
            Halaman server {page} dari {pages} · {PAGE_SIZE} entri per halaman · waktu ditampilkan dalam WIB.
          </span>
          {pages > 1 && (
            <span className="flex gap-2">
              <AdminButton icon="chevronLeft" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                Lebih baru
              </AdminButton>
              <AdminButton icon="chevronRight" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>
                Lebih lama
              </AdminButton>
            </span>
          )}
        </div>
      </div>

      <SidePanel
        open={!!detail}
        onClose={() => setDetailId(null)}
        wide
        title={detail ? detail.action : ""}
        subtitle={detail ? `#${detail.id} · ${fmtDate(detail.createdAt, true)} WIB` : undefined}
        footer={
          detail && (
            <>
              <AdminButton icon="clipboard" onClick={() => copyJson(detail)}>
                Salin JSON
              </AdminButton>
              <AdminButton
                variant="primary"
                icon="search"
                onClick={() => {
                  setEntityFocus({ type: detail.entityType, id: detail.entityId });
                  setPage(1);
                  setDetailId(null);
                }}
              >
                Riwayat entitas ini
              </AdminButton>
            </>
          )
        }
      >
        {detail && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-lg bg-canvas px-2 py-1 text-xs">{detail.action}</code>
              <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-1 text-xs text-ink-muted">
                <Icon name="lock" size={12} /> Tidak dapat diubah
              </span>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                ["Aktor", `${actorName(detail)} (${roleLabel(detail.actorRole)})`],
                ["Email aktor", detail.actor?.email ?? "—"],
                ["Entitas", `${entityLabel(detail.entityType)} · ${detail.entityId}`],
                ["Alamat IP", detail.ipAddress ?? "—"],
                ["Perangkat", detail.userAgent ?? "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-ink-muted">{k}</dt>
                  <dd className="font-medium break-words">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-col gap-1.5">
              <h3 className="text-sm font-semibold">Alasan</h3>
              <p className={cx("rounded-2xl bg-canvas p-4 text-sm", !detail.reason && "text-ink-muted")}>
                {detail.reason ?? "Tidak ada alasan yang dicatat."}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Perbedaan nilai</h3>
              <DiffView before={detail.beforeData} after={detail.afterData} />
            </div>
          </div>
        )}
      </SidePanel>
    </>
  );
}

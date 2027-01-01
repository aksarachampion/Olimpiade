"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminButton, AdminStat, DataTable, SelectInput, StatusPill, fmtDate, rupiah, useToast, type Column } from "@/components/admin/kit";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Card, Note, ProgressBar } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";

/* ---------- Tipe data dari /api/admin/reports ---------- */

type RegType = "FREE" | "VIP";
type SubjectRow = {
  id: string;
  event: string;
  subject: string;
  level: string;
  status: string;
  windowStartAt: string;
  active: number;
  registered: number;
};
type Report = {
  competition: { id: string; name: string; slug: string } | null;
  competitions: { id: string; name: string; status: string }[];
  participants: { accounts: number; registered: number; active: number };
  registrations: { type: RegType; status: string; count: number }[];
  perLevel: { level: string; free: number; vip: number }[];
  revenue: { paidAmount: string; feeAmount: string; paidCount: number; byPurpose: { purpose: string; amount: string; count: number }[] };
  pending: { paymentVerification: number; paymentVerificationAmount: string; paymentUnpaid: number; registrationReview: number; expiryCases: number };
  subjects: SubjectRow[];
  exports: { resultsAvailable: boolean; publishedRankings: number };
};

type ExportKind = "peserta" | "pendaftaran" | "pembayaran" | "hasil";

const REG_STATUS_ORDER = ["ACTIVE", "PENDING_REVIEW", "AWAITING_PAYMENT", "DRAFT", "REJECTED", "CANCELLED"] as const;
const REG_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Aktif",
  PENDING_REVIEW: "Menunggu tinjauan",
  AWAITING_PAYMENT: "Menunggu bayar",
  DRAFT: "Draf",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};
const SUBJECT_STATUS_LABEL: Record<string, string> = {
  SCHEDULED: "Terjadwal",
  ONGOING: "Berlangsung",
  CLOSED: "Selesai",
  SCORED: "Sudah dinilai",
  RANKED: "Sudah diranking",
  PUBLISHED: "Diumumkan",
};
const PURPOSE_LABEL: Record<string, string> = { REGISTRATION: "Pendaftaran VIP", SUBJECT_ADDON: "Tambah mapel", EVALUATION_ACCESS: "Akses evaluasi" };

const n = (v: number) => v.toLocaleString("id-ID");
const money = (v: string | number) => rupiah(Number(v));

/** Nama file dari header Content-Disposition (fallback: nama umum). */
function fileNameFrom(res: Response, fallback: string) {
  const m = /filename="?([^";]+)"?/i.exec(res.headers.get("Content-Disposition") ?? "");
  return m?.[1] ?? fallback;
}

export function LaporanClient() {
  const toast = useToast();
  const [competitionId, setCompetitionId] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<ExportKind | null>(null);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/reports${id ? `?competitionId=${encodeURIComponent(id)}` : ""}`, { cache: "no-store" });
      const data = await readJson<Report>(res);
      if (!res.ok || data.error) throw new Error(data.error?.message || `Permintaan gagal (HTTP ${res.status}).`);
      setReport(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat laporan dari server saat filter berubah
    void load(competitionId);
  }, [load, competitionId]);

  const download = async (kind: ExportKind) => {
    setDownloading(kind);
    try {
      const res = await fetch(`/api/admin/reports/export/${kind}${competitionId ? `?competitionId=${encodeURIComponent(competitionId)}` : ""}`, { cache: "no-store" });
      if (!res.ok) {
        const data = await readJson(res);
        throw new Error(data.error?.message || `Ekspor gagal (HTTP ${res.status}).`);
      }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileNameFrom(res, `${kind}.csv`);
      a.click();
      URL.revokeObjectURL(a.href);
      toast(`File ${a.download} diunduh`, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ekspor gagal. Coba lagi.", "danger");
    } finally {
      setDownloading(null);
    }
  };

  const r = report;
  const regCount = (type: RegType | null, status?: string) =>
    (r?.registrations ?? []).filter((x) => (type ? x.type === type : true) && (status ? x.status === status : true)).reduce((s, x) => s + x.count, 0);
  const totalReg = regCount(null);
  const pendingTotal = r ? r.pending.paymentVerification + r.pending.registrationReview + r.pending.expiryCases : 0;
  const levelMax = Math.max(1, ...(r?.perLevel ?? []).map((l) => l.free + l.vip));
  const scope = r?.competition?.name ?? "Semua event";

  const subjectColumns: Column<SubjectRow>[] = [
    ...(competitionId ? [] : [{ key: "event", header: "Event", sortable: true, value: (s: SubjectRow) => s.event, render: (s: SubjectRow) => <span className="text-ink-muted">{s.event}</span> }]),
    { key: "subject", header: "Mapel", sortable: true, value: (s) => s.subject, render: (s) => <span className="font-medium">{s.subject}</span> },
    { key: "level", header: "Jenjang", sortable: true, value: (s) => s.level },
    { key: "active", header: "Pendaftar aktif", align: "right", sortable: true, value: (s) => s.active, render: (s) => <span className="tabular font-semibold">{n(s.active)}</span> },
    { key: "registered", header: "Semua pendaftar", align: "right", sortable: true, secondary: true, value: (s) => s.registered, render: (s) => <span className="tabular text-ink-muted">{n(s.registered)}</span> },
    {
      key: "status",
      header: "Status",
      secondary: true,
      value: (s) => SUBJECT_STATUS_LABEL[s.status] ?? s.status,
      render: (s) => <StatusPill status={s.status} label={SUBJECT_STATUS_LABEL[s.status] ?? s.status} />,
    },
    {
      key: "start",
      header: "Mulai",
      sortable: true,
      secondary: true,
      sortValue: (s) => Date.parse(s.windowStartAt),
      value: (s) => fmtDate(s.windowStartAt, true),
      render: (s) => <span className="text-ink-muted">{fmtDate(s.windowStartAt, true)}</span>,
    },
  ];

  const exportsList: { kind: ExportKind; title: string; text: string; icon: "user" | "clipboard" | "card" | "medal"; disabled?: string }[] = [
    { kind: "peserta", title: "Peserta", text: competitionId ? "Akun peserta yang mendaftar event ini, lengkap dengan profil & kontak." : "Semua akun peserta, lengkap dengan profil, kontak, dan ringkasan pendaftaran.", icon: "user" },
    { kind: "pendaftaran", title: "Pendaftaran", text: "Satu baris per pendaftaran: jalur, status, jenjang, dan daftar mapel yang dipilih.", icon: "clipboard" },
    { kind: "pembayaran", title: "Pembayaran", text: "Semua tagihan (invoice, jumlah, status, metode verifikasi, waktu bayar).", icon: "card" },
    {
      kind: "hasil",
      title: "Hasil & peringkat",
      text: "Peringkat dari ranking yang sudah diterbitkan, per mapel.",
      icon: "medal",
      disabled: r && !r.exports.resultsAvailable ? "Belum ada ranking yang diterbitkan untuk filter ini. Terbitkan ranking di menu Ranking terlebih dahulu." : undefined,
    },
  ];

  return (
    <>
      <PageHeader title="Laporan & Ekspor" subtitle="Ringkasan pendaftaran, pendapatan, dan mapel per event, serta unduhan CSV." showBack={false}>
        <label className="flex items-center gap-2">
          <span className="sr-only">Pilih event</span>
          <SelectInput
            value={competitionId}
            onChange={(e) => setCompetitionId(e.target.value)}
            options={[{ value: "", label: "Semua event" }, ...(r?.competitions ?? []).map((c) => ({ value: c.id, label: c.name }))]}
            className="h-11 w-[min(320px,80vw)]"
          />
        </label>
        <AdminButton icon="refresh" onClick={() => void load(competitionId)} disabled={loading}>
          Muat ulang
        </AdminButton>
      </PageHeader>

      {error && (
        <Note tone="warning">
          Gagal memuat laporan: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load(competitionId)}>
            Coba lagi
          </button>
        </Note>
      )}

      <section aria-label={`Ringkasan ${scope}`} aria-busy={loading} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat
          label="Peserta terdaftar"
          value={r ? n(r.participants.registered) : "…"}
          hint={r ? `${n(r.participants.active)} aktif · ${n(r.participants.accounts)} akun peserta` : undefined}
          icon="user"
          tone="blue"
        />
        <AdminStat
          label="Pendaftaran"
          value={r ? n(totalReg) : "…"}
          hint={r ? `VIP ${n(regCount("VIP"))} · Gratis ${n(regCount("FREE"))}` : undefined}
          icon="clipboard"
          tone="lime"
        />
        <AdminStat label="Pendapatan (lunas)" value={r ? money(r.revenue.paidAmount) : "…"} hint={r ? `${n(r.revenue.paidCount)} pembayaran lunas` : undefined} icon="card" tone="green" />
        <AdminStat
          label="Menunggu tindakan"
          value={r ? n(pendingTotal) : "…"}
          hint="Verifikasi bayar & tinjauan"
          icon="clock"
          tone={pendingTotal ? "amber" : "green"}
          href={r && r.pending.paymentVerification ? "/admin/pembayaran" : r && r.pending.registrationReview ? "/admin/pendaftaran" : undefined}
        />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold tracking-tight">Pendaftaran per jalur & status</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted">
                  <th scope="col" className="py-2 font-medium">Status</th>
                  <th scope="col" className="py-2 text-right font-medium">Gratis</th>
                  <th scope="col" className="py-2 text-right font-medium">VIP</th>
                  <th scope="col" className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {REG_STATUS_ORDER.map((s) => (
                  <tr key={s} className="border-t border-line-soft">
                    <th scope="row" className="py-2.5 text-left font-normal">
                      <StatusPill status={s} label={REG_STATUS_LABEL[s]} />
                    </th>
                    <td className="tabular py-2.5 text-right">{r ? n(regCount("FREE", s)) : "…"}</td>
                    <td className="tabular py-2.5 text-right">{r ? n(regCount("VIP", s)) : "…"}</td>
                    <td className="tabular py-2.5 text-right font-semibold">{r ? n(regCount(null, s)) : "…"}</td>
                  </tr>
                ))}
                <tr className="border-t border-line">
                  <th scope="row" className="py-2.5 text-left font-semibold">Total</th>
                  <td className="tabular py-2.5 text-right font-semibold">{r ? n(regCount("FREE")) : "…"}</td>
                  <td className="tabular py-2.5 text-right font-semibold">{r ? n(regCount("VIP")) : "…"}</td>
                  <td className="tabular py-2.5 text-right font-semibold">{r ? n(totalReg) : "…"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold tracking-tight">Peserta aktif per jenjang</h2>
          {r && r.perLevel.length === 0 ? (
            <p className="text-sm text-ink-muted">Belum ada pendaftaran aktif.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {(r?.perLevel ?? []).map((l) => (
                <li key={l.level} className="flex flex-col gap-1.5">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{l.level}</span>
                    <span className="tabular text-ink-muted">
                      <strong className="text-ink">{n(l.free + l.vip)}</strong> · VIP {n(l.vip)} · Gratis {n(l.free)}
                    </span>
                  </span>
                  <ProgressBar value={l.free + l.vip} max={levelMax} label={`Peserta aktif ${l.level}`} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold tracking-tight">Pendapatan</h2>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-2xl bg-canvas p-3">
              <span className="block text-xs text-ink-muted">Total lunas</span>
              <span className="tabular text-lg font-semibold">{r ? money(r.revenue.paidAmount) : "…"}</span>
            </div>
            <div className="rounded-2xl bg-canvas p-3">
              <span className="block text-xs text-ink-muted">Biaya layanan tercatat</span>
              <span className="tabular text-lg font-semibold">{r ? money(r.revenue.feeAmount) : "…"}</span>
            </div>
            {(r?.revenue.byPurpose ?? []).map((p) => (
              <div key={p.purpose} className="rounded-2xl bg-canvas p-3">
                <span className="block text-xs text-ink-muted">
                  {PURPOSE_LABEL[p.purpose] ?? p.purpose} · {n(p.count)}×
                </span>
                <span className="tabular font-semibold">{money(p.amount)}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-ink-muted">Hanya pembayaran berstatus Lunas. Pembayaran menunggu verifikasi tidak dihitung.</p>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Menunggu tindakan</h2>
          {[
            { label: "Bukti bayar menunggu verifikasi", value: r?.pending.paymentVerification, extra: r && r.pending.paymentVerification ? money(r.pending.paymentVerificationAmount) : null, href: "/admin/pembayaran" },
            { label: "Kasus tagihan kedaluwarsa", value: r?.pending.expiryCases, extra: null, href: "/admin/pembayaran" },
            { label: "Pendaftaran Gratis menunggu tinjauan", value: r?.pending.registrationReview, extra: null, href: "/admin/pendaftaran" },
            { label: "Tagihan belum dibayar", value: r?.pending.paymentUnpaid, extra: null, href: "/admin/pembayaran" },
          ].map((row) => (
            <Link key={row.label} href={row.href} className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-2.5 text-sm transition hover:bg-line-soft">
              <span className="flex flex-col">
                <span>{row.label}</span>
                {row.extra && <span className="text-xs text-ink-muted">Senilai {row.extra}</span>}
              </span>
              <span className="flex items-center gap-2">
                <span className="tabular font-semibold">{row.value === undefined ? "…" : n(row.value)}</span>
                <Icon name="chevronRight" size={16} className="text-ink-muted" />
              </span>
            </Link>
          ))}
        </Card>
      </div>

      <section aria-label="Mapel & pendaftar" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Mapel & jumlah pendaftar</h2>
          <span className="text-xs text-ink-muted">Pendaftar aktif = pendaftaran berstatus Aktif. Semua pendaftar = tanpa yang ditolak/dibatalkan.</span>
        </div>
        <DataTable
          rows={r?.subjects ?? []}
          columns={subjectColumns}
          getKey={(s) => s.id}
          searchText={(s) => `${s.event} ${s.subject} ${s.level}`}
          searchPlaceholder="Cari mapel atau jenjang…"
          filters={[
            {
              key: "level",
              label: "Jenjang",
              options: [...new Set((r?.subjects ?? []).map((s) => s.level))].map((l) => ({ value: l, label: l })),
              get: (s) => s.level,
            },
          ]}
          pageSize={12}
          emptyText={loading ? "Memuat mapel…" : "Belum ada mapel untuk filter ini"}
          exportName={`mapel-pendaftar-${r?.competition?.slug ?? "semua-event"}`}
        />
      </section>

      <section aria-label="Ekspor CSV" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Ekspor CSV</h2>
          <span className="text-xs text-ink-muted">Cakupan: {scope}. File UTF-8, siap dibuka di Excel/Google Sheets. Setiap ekspor tercatat di audit log.</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {exportsList.map((x) => (
            <Card key={x.kind} className="flex flex-col gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue-deep">
                <Icon name={x.icon} size={20} />
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="font-semibold">{x.title}</h3>
                <p className="text-sm leading-relaxed text-ink-muted">{x.text}</p>
              </div>
              {x.disabled && <p className="text-xs leading-relaxed text-warning">{x.disabled}</p>}
              <AdminButton
                icon="download"
                className="mt-auto"
                disabled={!r || Boolean(x.disabled) || downloading !== null}
                onClick={() => void download(x.kind)}
              >
                {downloading === x.kind ? "Menyiapkan…" : "Unduh CSV"}
              </AdminButton>
            </Card>
          ))}
        </div>
      </section>
    </>
  );
}

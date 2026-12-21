"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import {
  AdminButton,
  AdminStat,
  ConfirmDialog,
  DataTable,
  Field,
  RowAction,
  Segmented,
  SidePanel,
  TextArea,
  TextInput,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note, cx } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";

/* ---------- Tipe data dari /api/admin/loyalty ---------- */

type BoardRow = {
  rank: number;
  userId: string;
  name: string;
  email: string;
  school: string | null;
  level: string | null;
  points: number;
  txCount: number;
  lastAt: string | null;
};
type LedgerRow = {
  id: string;
  userId: string;
  delta: number;
  sourceType: string;
  sourceRef: string | null;
  reason: string;
  reversesTransactionId: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string; profile: { fullName: string } | null };
  createdBy: { name: string } | null;
  reversals: { id: string }[];
};
type Overview = {
  board: BoardRow[];
  ledger: LedgerRow[];
  stats: { totalPoints: number; transactions: number; manualAdjustments: number; participantsWithPoints: number };
};
type Person = { id: string; name: string; email: string };
type Tab = "board" | "ledger";

const SOURCE_LABEL: Record<string, string> = {
  ADMIN_ADJUSTMENT: "Penyesuaian admin",
  REVERSAL: "Pembatalan",
  EXAM_COMPLETED: "Menyelesaikan ujian",
  VIP_REGISTRATION: "Aktivasi VIP",
  RANKING_MEDAL: "Bonus medali",
  MERCHANDISE_PRIME: "Pembelian Merchandise Prime",
  MERCHANDISE_ELITE: "Pembelian Merchandise Elite",
};
const fmtPts = (n: number) => n.toLocaleString("id-ID");
const signed = (n: number) => (n > 0 ? `+${fmtPts(n)}` : fmtPts(n));
const ledgerName = (t: LedgerRow) => t.user.profile?.fullName || t.user.name;

export function LoyaltyManager() {
  const toast = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("board");
  const [adjust, setAdjust] = useState<{ who: Person[]; delta: string; reason: string; touched: boolean; requestId: string } | null>(null);
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<Person[]>([]);
  const [reverse, setReverse] = useState<LedgerRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await adminFetch<Overview>("/api/admin/loyalty"));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data dari server saat halaman dibuka
    void load();
  }, [load]);

  // Cari peserta untuk penyesuaian (memakai API daftar peserta).
  useEffect(() => {
    const q = search.trim();
    if (!adjust || q.length < 2) return;
    const t = setTimeout(async () => {
      try {
        const res = await adminFetch<{ rows: { id: string; name: string; email: string; profile: { fullName: string } | null }[] }>(
          `/api/admin/participants?pageSize=8&q=${encodeURIComponent(q)}`,
        );
        setMatches(res.rows.map((r) => ({ id: r.id, name: r.profile?.fullName || r.name, email: r.email })));
      } catch {
        setMatches([]);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [search, adjust]);

  const openAdjust = (who: Person | null = null) => {
    setAdjust({ who: who ? [who] : [], delta: "", reason: "", touched: false, requestId: crypto.randomUUID() });
    setSearch("");
    setMatches([]);
  };

  const delta = adjust ? Number(adjust.delta) : 0;
  const adjustErrors = adjust
    ? {
        who: adjust.who.length ? "" : "Pilih minimal satu peserta",
        delta: !adjust.delta || !Number.isInteger(delta) || delta === 0 ? "Jumlah wajib bilangan bulat ≠ 0" : "",
        reason: adjust.reason.trim().length < 5 ? "Alasan wajib, minimal 5 karakter" : "",
      }
    : null;

  const submitAdjust = async () => {
    if (!adjust || !adjustErrors) return;
    if (Object.values(adjustErrors).some(Boolean)) {
      setAdjust({ ...adjust, touched: true });
      return;
    }
    setBusy(true);
    try {
      await adminFetch("/api/admin/loyalty", "POST", { userIds: adjust.who.map((p) => p.id), delta, reason: adjust.reason.trim(), requestId: adjust.requestId });
      const target = adjust.who.length === 1 ? adjust.who[0].name : `${adjust.who.length} peserta`;
      toast(`${signed(delta)} poin untuk ${target} tercatat di ledger & audit log`, "success");
      setAdjust(null);
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const doReverse = async (t: LedgerRow, reason: string) => {
    setBusy(true);
    try {
      await adminFetch(`/api/admin/loyalty/${t.id}/reverse`, "POST", { reason });
      toast(`Transaksi #${t.id} dibatalkan dengan transaksi pembalik ${signed(-t.delta)}`, "warning");
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const boardCols: Column<BoardRow>[] = [
    { key: "rank", header: "#", sortable: true, value: (r) => r.rank, className: "tabular w-12" },
    {
      key: "name",
      header: "Peserta",
      sortable: true,
      value: (r) => r.name,
      render: (r) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{r.name}</span>
          <span className="truncate text-xs text-ink-muted">{[r.school, r.level].filter(Boolean).join(" · ") || r.email}</span>
        </span>
      ),
    },
    { key: "points", header: "Poin", align: "right", sortable: true, value: (r) => r.points, render: (r) => <span className="tabular font-semibold">{fmtPts(r.points)}</span> },
    { key: "tx", header: "Transaksi", align: "right", sortable: true, secondary: true, value: (r) => r.txCount, className: "tabular" },
    { key: "last", header: "Terakhir", secondary: true, sortable: true, sortValue: (r) => (r.lastAt ? Date.parse(r.lastAt) : 0), value: (r) => (r.lastAt ? fmtDate(r.lastAt, true) : "—") },
  ];

  const ledgerCols: Column<LedgerRow>[] = [
    {
      key: "at",
      header: "Waktu",
      sortable: true,
      sortValue: (t) => Date.parse(t.createdAt),
      value: (t) => fmtDate(t.createdAt, true),
      render: (t) => (
        <span className="flex flex-col">
          <span className="tabular whitespace-nowrap">{fmtDate(t.createdAt, true)}</span>
          <span className="text-xs text-ink-muted">#{t.id}</span>
        </span>
      ),
    },
    { key: "who", header: "Peserta", sortable: true, value: (t) => ledgerName(t) },
    {
      key: "delta",
      header: "Poin",
      align: "right",
      sortable: true,
      value: (t) => t.delta,
      render: (t) => <span className={cx("tabular font-semibold", t.delta >= 0 ? "text-success" : "text-danger")}>{signed(t.delta)}</span>,
    },
    {
      key: "source",
      header: "Sumber",
      value: (t) => SOURCE_LABEL[t.sourceType] ?? t.sourceType,
      render: (t) => (
        <span className="flex flex-col">
          <span>{SOURCE_LABEL[t.sourceType] ?? t.sourceType}</span>
          {t.reversals.length > 0 && <span className="text-xs text-warning">Sudah dibatalkan</span>}
        </span>
      ),
    },
    { key: "reason", header: "Alasan", secondary: true, value: (t) => t.reason, render: (t) => <span className="line-clamp-2 max-w-[260px] text-xs">{t.reason}</span> },
    { key: "by", header: "Oleh", secondary: true, value: (t) => t.createdBy?.name ?? "Sistem" },
  ];

  const stats = data?.stats;

  return (
    <>
      <PageHeader title="Poin Loyalti" subtitle="Leaderboard poin, ledger transaksi, dan penyesuaian manual ber-audit." showBack={false}>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
        <AdminButton variant="primary" icon="plus" onClick={() => openAdjust()}>
          Penyesuaian manual / massal
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan poin" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Peserta dengan poin" value={stats ? fmtPts(stats.participantsWithPoints) : "…"} hint="Saldo lebih dari 0" icon="user" tone="blue" />
        <AdminStat label="Total poin beredar" value={stats ? fmtPts(stats.totalPoints) : "…"} hint="Jumlah seluruh delta ledger" icon="star" tone="lime" />
        <AdminStat label="Transaksi ledger" value={stats ? fmtPts(stats.transactions) : "…"} hint="Koreksi lewat transaksi pembalik" icon="layers" tone="navy" />
        <AdminStat label="Penyesuaian manual" value={stats ? fmtPts(stats.manualAdjustments) : "…"} hint="Wajib alasan, tercatat di audit log" icon="edit" tone="amber" />
      </section>

      <Note>
        Poin otomatis: menyelesaikan ujian (loyalty.points_per_exam) dan aktivasi VIP (+5 setiap pendaftaran event jalur VIP, bukan sekali per akun); besarannya diatur di
        Pengaturan Sistem. Nilai final masih menunggu keputusan DEC-15.
      </Note>

      <Segmented
        id="loyalty-tab"
        label="Tampilan"
        value={tab}
        onChange={setTab}
        options={[
          { value: "board", label: "Leaderboard", count: data?.board.length },
          { value: "ledger", label: "Ledger terbaru", count: data?.ledger.length },
        ]}
      />

      {error ? (
        <Note tone="warning">
          Gagal memuat poin loyalti: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : tab === "board" ? (
        <DataTable
          rows={data?.board ?? []}
          columns={boardCols}
          getKey={(r) => r.userId}
          searchText={(r) => `${r.name} ${r.email} ${r.school ?? ""}`}
          searchPlaceholder="Cari peserta…"
          emptyText={loading ? "Memuat leaderboard…" : "Belum ada peserta dengan transaksi poin"}
          rowActions={(r) => <RowAction icon="edit" label={`Sesuaikan poin ${r.name}`} onClick={() => openAdjust({ id: r.userId, name: r.name, email: r.email })} />}
          exportName="leaderboard-poin"
        />
      ) : (
        <DataTable
          rows={data?.ledger ?? []}
          columns={ledgerCols}
          getKey={(t) => t.id}
          searchText={(t) => `${t.id} ${ledgerName(t)} ${t.user.email} ${t.reason} ${t.sourceType}`}
          searchPlaceholder="Cari peserta, alasan, ID transaksi…"
          emptyText={loading ? "Memuat ledger…" : "Belum ada transaksi poin"}
          rowActions={(t) =>
            t.sourceType !== "REVERSAL" && t.reversals.length === 0 ? (
              <RowAction icon="refresh" tone="danger" label={`Batalkan transaksi #${t.id}`} onClick={() => setReverse(t)} />
            ) : null
          }
          exportName="ledger-poin"
        />
      )}
      {data && <p className="text-xs text-ink-muted">Leaderboard menampilkan 200 saldo teratas; ledger menampilkan 200 transaksi terbaru.</p>}

      <SidePanel
        open={adjust !== null}
        onClose={() => setAdjust(null)}
        title="Penyesuaian poin manual"
        subtitle="Tercatat sebagai transaksi baru di ledger dan audit log."
        footer={
          adjust && (
            <>
              <AdminButton onClick={() => setAdjust(null)}>Batal</AdminButton>
              <AdminButton variant="primary" icon="check" disabled={busy} onClick={() => void submitAdjust()}>
                {busy ? "Menyimpan…" : "Simpan penyesuaian"}
              </AdminButton>
            </>
          )
        }
      >
        {adjust && adjustErrors && (
          <div className="flex flex-col gap-4">
            {adjust.who.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-medium">Peserta terpilih ({adjust.who.length})</span>
                <ul className="flex flex-wrap gap-2">
                  {adjust.who.map((p) => (
                    <li key={p.id} className="flex items-center gap-1.5 rounded-full bg-canvas py-1 pr-1 pl-3 text-sm">
                      <span className="max-w-[180px] truncate font-medium" title={p.email}>{p.name}</span>
                      <button
                        type="button"
                        aria-label={`Hapus ${p.name}`}
                        onClick={() => setAdjust({ ...adjust, who: adjust.who.filter((x) => x.id !== p.id) })}
                        className="flex size-7 items-center justify-center rounded-full text-ink-muted hover:bg-line-soft hover:text-ink"
                      >
                        <Icon name="close" size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(
              <Field label={adjust.who.length ? "Tambah peserta lain" : "Peserta"} hint={adjust.touched && adjustErrors.who ? <span className="text-danger">{adjustErrors.who}</span> : "Ketik minimal 2 huruf nama, email, atau sekolah. Bisa memilih lebih dari satu peserta."}>
                {(id) => (
                  <div className="flex flex-col gap-2">
                    <TextInput id={id} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari peserta…" autoComplete="off" />
                    {search.trim().length >= 2 && (
                      <ul className="flex flex-col divide-y divide-line-soft rounded-2xl border border-line-soft">
                        {matches.length ? (
                          matches.map((m) => {
                            const picked = adjust.who.some((x) => x.id === m.id);
                            return (
                              <li key={m.id}>
                                <button
                                  type="button"
                                  aria-pressed={picked}
                                  onClick={() => setAdjust({ ...adjust, who: picked ? adjust.who.filter((x) => x.id !== m.id) : [...adjust.who, m] })}
                                  className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-canvas"
                                >
                                  <span className="flex min-w-0 flex-col">
                                    <span className="text-sm font-medium">{m.name}</span>
                                    <span className="truncate text-xs text-ink-muted">{m.email}</span>
                                  </span>
                                  {picked && <Icon name="check" size={16} className="flex-none text-success" />}
                                </button>
                              </li>
                            );
                          })
                        ) : (
                          <li className="px-4 py-3 text-sm text-ink-muted">Tidak ada peserta cocok.</li>
                        )}
                      </ul>
                    )}
                  </div>
                )}
              </Field>
            )}
            <Field label="Jumlah poin (+ tambah, − kurangi)" hint={adjust.touched && adjustErrors.delta ? <span className="text-danger">{adjustErrors.delta}</span> : "Pengurangan ditolak bila saldo tidak cukup."}>
              {(id) => (
                <TextInput id={id} inputMode="numeric" value={adjust.delta} onChange={(e) => setAdjust({ ...adjust, delta: e.target.value.replace(/[^\d-]/g, "") })} placeholder="mis. 50 atau -20" />
              )}
            </Field>
            <Field label="Alasan" hint={adjust.touched && adjustErrors.reason ? <span className="text-danger">{adjustErrors.reason}</span> : "Tercatat di ledger & audit log."}>
              {(id) => <TextArea id={id} rows={3} value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />}
            </Field>
            <p className="flex items-center gap-2 text-xs text-ink-muted">
              <Icon name="lock" size={14} /> Transaksi tidak dapat diubah; koreksi dengan membatalkan transaksi.
            </p>
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={reverse !== null}
        onClose={() => setReverse(null)}
        danger
        requireReason
        title="Batalkan transaksi poin?"
        text={reverse ? `Transaksi #${reverse.id} (${signed(reverse.delta)} poin, ${ledgerName(reverse)}) dibatalkan dengan transaksi pembalik ${signed(-reverse.delta)}.` : undefined}
        confirmLabel="Batalkan transaksi"
        onConfirm={(reason) => {
          if (reverse) void doReverse(reverse, reason);
        }}
      />
    </>
  );
}

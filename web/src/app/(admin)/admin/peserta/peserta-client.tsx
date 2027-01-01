"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AdminButton,
  AdminStat,
  ConfirmDialog,
  DataTable,
  RowAction,
  Segmented,
  SidePanel,
  StatusPill,
  fmtDate,
  rupiah,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { TempPasswordDialog, postAdminJson, whatsappChatHref, type TempPasswordInfo } from "@/components/admin/temp-password-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Note } from "@/components/ui/primitives";
import { Avatar, EmptyBlock, KV, Section, Timeline, TypeBadge, copyText } from "./parts";

/* ---------- Tipe data dari /api/admin/participants ---------- */

type UserStatus = "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
type RegLite = { id: string; status: string; registrationType: "FREE" | "VIP"; competition: { name: string } };
type Row = {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  profile: { fullName: string; whatsappNumber: string; schoolName: string; grade: string | null; educationLevel: { name: string } | null } | null;
  registrations: RegLite[];
};
type ListResponse = {
  total: number;
  page: number;
  pageSize: number;
  rows: Row[];
  counts: Partial<Record<UserStatus, number>>;
  withoutRegistration: number;
  newThisWeek: number;
};
type Detail = {
  user: Omit<Row, "profile" | "registrations"> & {
    profile: {
      fullName: string;
      address: string;
      whatsappNumber: string;
      schoolName: string;
      placeOfBirth: string | null;
      birthDate: string | null;
      grade: string | null;
      guardianName: string | null;
      educationLevel: { name: string } | null;
    } | null;
    registrations: (RegLite & {
      submittedAt: string | null;
      activatedAt: string | null;
      reviewNote: string | null;
      createdAt: string;
      educationLevel: { name: string };
      subjects: { id: string; competitionSubject: { subject: { name: string } } }[];
      payments: { id: string; reference: string; invoiceNumber: string; purpose: string; amount: string; status: string; createdAt: string; paidAt: string | null }[];
    })[];
    examSessions: { id: string; status: string; startedAt: string; submittedAt: string | null; competitionSubject: { subject: { name: string } } }[];
    certificates: { id: string; certificateNumber: string; type: string; status: string; issuedAt: string | null }[];
  };
  points: number;
  loyalty: { id: string; delta: number; reason: string; sourceType: string; createdAt: string }[];
  statusLog: { id: string; action: string; afterData: { status?: string } | null; reason: string | null; createdAt: string; actor: { name: string } | null }[];
};

type Tab = "profil" | "pendaftaran" | "pembayaran" | "ujian" | "sertifikat" | "poin";
type View = "ALL" | UserStatus;
type StatusChange = { id: string; name: string; to: "ACTIVE" | "SUSPENDED" };

const PAGE_SIZE = 25;
const USER_STATUS: Record<UserStatus, { pill: string; label: string }> = {
  ACTIVE: { pill: "ACTIVE", label: "Aktif" },
  PENDING_VERIFICATION: { pill: "PENDING", label: "Belum verifikasi" },
  SUSPENDED: { pill: "SUSPENDED", label: "Ditangguhkan" },
  DEACTIVATED: { pill: "INACTIVE", label: "Nonaktif" },
};
const UserStatusPill = ({ status }: { status: UserStatus }) => <StatusPill status={USER_STATUS[status].pill} label={USER_STATUS[status].label} />;
const displayName = (r: { name: string; profile: { fullName: string } | null }) => r.profile?.fullName || r.name;
const PAYMENT_STATUS_LABEL: Record<string, string> = { PENDING_VERIFICATION: "Menunggu verifikasi" };

export function PesertaClient() {
  const toast = useToast();
  const [view, setView] = useState<View>("ALL");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [tab, setTab] = useState<Tab>("profil");
  const [confirm, setConfirm] = useState<StatusChange | null>(null);
  const [resetTarget, setResetTarget] = useState<{ id: string; name: string; email: string; whatsapp: string | null } | null>(null);
  const [tempPassword, setTempPassword] = useState<TempPasswordInfo | null>(null);
  const [busy, setBusy] = useState(false);

  // Pencarian dikirim ke server setelah pengguna berhenti mengetik.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (q) qs.set("q", q);
    if (view !== "ALL") qs.set("status", view);
    try {
      setData(await adminFetch<ListResponse>(`/api/admin/participants?${qs}`));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [page, q, view]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data dari server saat filter berubah
    void load();
  }, [load]);

  const loadDetail = useCallback(async (id: string) => {
    setDetail(null);
    setDetailError("");
    try {
      setDetail(await adminFetch<Detail>(`/api/admin/participants/${id}`));
    } catch (e) {
      setDetailError(errorMessage(e));
    }
  }, []);

  const openDetail = (r: Row, t: Tab = "profil") => {
    setOpenId(r.id);
    setTab(t);
    void loadDetail(r.id);
  };

  const applyStatus = async (change: StatusChange, reason: string) => {
    setBusy(true);
    try {
      const res = await adminFetch<{ status: UserStatus; revokedSessions: number }>(`/api/admin/participants/${change.id}`, "PATCH", {
        status: change.to,
        reason,
      });
      toast(
        change.to === "SUSPENDED"
          ? `${change.name} ditangguhkan. ${res.revokedSessions} sesi login diakhiri; tercatat di audit log.`
          : `${change.name} diaktifkan kembali.`,
        change.to === "SUSPENDED" ? "warning" : "success",
      );
      await load();
      if (openId === change.id) await loadDetail(change.id);
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (target: NonNullable<typeof resetTarget>, reason: string) => {
    setBusy(true);
    try {
      const res = await postAdminJson<{ temporaryPassword: string; revokedSessions: number }>(
        `/api/admin/participants/${target.id}/reset-password`,
        { reason },
      );
      setTempPassword({
        title: "Password peserta berhasil direset",
        name: target.name,
        email: target.email,
        password: res.temporaryPassword,
        whatsappHref: whatsappChatHref(target.whatsapp),
        message:
          `Halo ${target.name}, password akun Aksara Champion Anda sudah direset oleh panitia.\n\n` +
          `Email: ${target.email}\nPassword sementara: ${res.temporaryPassword}\n\n` +
          "Silakan masuk, lalu SEGERA ganti password di menu Pengaturan Akun. Jangan bagikan password ini kepada siapa pun.",
        notice: (
          <Note tone="warning">
            <strong>Peserta belum dipaksa mengganti password otomatis.</strong> Minta peserta segera menggantinya di menu Pengaturan Akun setelah
            berhasil masuk. {res.revokedSessions} sesi login lama telah diakhiri.
          </Note>
        ),
      });
      if (openId === target.id) await loadDetail(target.id);
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const rows = data?.rows ?? [];
  const counts = data?.counts ?? {};
  const totalAll = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Peserta",
      sortable: true,
      value: (r) => `${displayName(r)} ${r.email}`,
      render: (r) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={displayName(r)} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{displayName(r)}</span>
            <span className="truncate text-xs text-ink-muted">{r.email}</span>
          </span>
        </span>
      ),
    },
    { key: "whatsapp", header: "WhatsApp", secondary: true, className: "tabular whitespace-nowrap", value: (r) => r.profile?.whatsappNumber ?? "—" },
    {
      key: "school",
      header: "Sekolah",
      sortable: true,
      value: (r) => r.profile?.schoolName ?? "",
      render: (r) =>
        r.profile ? (
          <span className="flex min-w-0 flex-col">
            <span>{r.profile.schoolName}</span>
            <span className="text-xs text-ink-muted">
              {r.profile.educationLevel?.name ?? "Jenjang belum diisi"}
              {r.profile.grade ? ` · Kelas ${r.profile.grade}` : ""}
            </span>
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Profil belum dilengkapi</span>
        ),
    },
    {
      key: "reg",
      header: "Pendaftaran",
      value: (r) => (r.registrations.length ? r.registrations.map((g) => `${g.registrationType} ${g.status}`).join("; ") : "Belum mendaftar"),
      render: (r) => {
        const g = r.registrations[0];
        return g ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <TypeBadge type={g.registrationType} />
            <StatusPill status={g.status} />
            {r.registrations.length > 1 && <span className="text-xs text-ink-muted">+{r.registrations.length - 1} event</span>}
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Belum mendaftar</span>
        );
      },
    },
    { key: "status", header: "Status akun", value: (r) => USER_STATUS[r.status].label, render: (r) => <UserStatusPill status={r.status} /> },
    {
      key: "createdAt",
      header: "Tanggal daftar",
      sortable: true,
      sortValue: (r) => Date.parse(r.createdAt),
      value: (r) => fmtDate(r.createdAt),
      secondary: true,
      render: (r) => <span className="tabular whitespace-nowrap">{fmtDate(r.createdAt)}</span>,
    },
  ];

  const open = detail?.user.id === openId ? detail : null;
  const u = open?.user;
  const pays = u?.registrations.flatMap((g) => g.payments.map((p) => ({ ...p, competition: g.competition.name }))) ?? [];
  const listRow = rows.find((r) => r.id === openId);
  const panelName = u ? displayName(u) : listRow ? displayName(listRow) : "";

  return (
    <>
      <PageHeader title="Peserta" subtitle="Akun peserta terdaftar. Cari, tinjau detail, dan kelola status akun." showBack={false}>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Total peserta" value={data ? totalAll.toLocaleString("id-ID") : "…"} hint={data ? `+${data.newThisWeek} dalam 7 hari terakhir` : undefined} icon="user" tone="blue" />
        <AdminStat label="Akun aktif" value={data ? (counts.ACTIVE ?? 0).toLocaleString("id-ID") : "…"} icon="check" tone="green" />
        <AdminStat
          label="Belum mendaftar event"
          value={data ? data.withoutRegistration.toLocaleString("id-ID") : "…"}
          hint="Akun tanpa pendaftaran"
          icon="clipboard"
          tone="amber"
          href="/admin/pendaftaran"
        />
        <AdminStat
          label="Ditangguhkan / nonaktif"
          value={data ? ((counts.SUSPENDED ?? 0) + (counts.DEACTIVATED ?? 0)).toLocaleString("id-ID") : "…"}
          hint="Tidak dapat login"
          icon="lock"
          tone="red"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented<View>
          id="peserta-view"
          label="Status akun"
          value={view}
          onChange={(v) => {
            setView(v);
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "Semua", count: totalAll },
            { value: "ACTIVE", label: "Aktif", count: counts.ACTIVE ?? 0 },
            { value: "PENDING_VERIFICATION", label: "Belum verifikasi", count: counts.PENDING_VERIFICATION ?? 0 },
            { value: "SUSPENDED", label: "Ditangguhkan", count: counts.SUSPENDED ?? 0 },
            { value: "DEACTIVATED", label: "Nonaktif", count: counts.DEACTIVATED ?? 0 },
          ]}
        />
        <label className="flex h-11 min-w-0 flex-[1_1_260px] items-center gap-2 rounded-full bg-surface px-4 text-ink-muted shadow-sm focus-within:ring-4 focus-within:ring-brand-blue/10">
          <Icon name="search" size={18} />
          <span className="sr-only">Cari peserta</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, email, WhatsApp, sekolah…"
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
      </div>

      {error ? (
        <Note tone="warning">
          Gagal memuat peserta: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : (
        <DataTable<Row>
          rows={rows}
          columns={columns}
          getKey={(r) => r.id}
          pageSize={PAGE_SIZE}
          emptyText={loading ? "Memuat peserta…" : q || view !== "ALL" ? "Tidak ada peserta sesuai pencarian" : "Belum ada peserta terdaftar"}
          exportName="peserta"
          onRowClick={(r) => openDetail(r)}
          rowActions={(r) => (
            <>
              <RowAction icon="eye" label={`Lihat detail ${displayName(r)}`} onClick={() => openDetail(r)} />
              {r.status === "ACTIVE" ? (
                <RowAction icon="lock" label={`Tangguhkan ${displayName(r)}`} tone="danger" onClick={() => setConfirm({ id: r.id, name: displayName(r), to: "SUSPENDED" })} />
              ) : r.status !== "PENDING_VERIFICATION" ? (
                <RowAction icon="refresh" label={`Aktifkan ${displayName(r)}`} onClick={() => setConfirm({ id: r.id, name: displayName(r), to: "ACTIVE" })} />
              ) : null}
            </>
          )}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
        <span>
          {data ? `${data.total.toLocaleString("id-ID")} peserta sesuai filter · halaman ${page} dari ${pages}.` : ""} Ekspor CSV berisi halaman yang sedang tampil.
        </span>
        {pages > 1 && (
          <span className="flex gap-2">
            <AdminButton icon="chevronLeft" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
              Sebelumnya
            </AdminButton>
            <AdminButton icon="chevronRight" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>
              Berikutnya
            </AdminButton>
          </span>
        )}
      </div>

      {/* Detail peserta */}
      <SidePanel
        open={!!openId}
        onClose={() => setOpenId(null)}
        wide
        title={panelName}
        subtitle={u ? `${u.email}${u.profile ? ` · ${u.profile.schoolName}` : ""}` : undefined}
        footer={
          u && (
            <>
              {u.profile && (
                <AdminButton
                  icon="chat"
                  onClick={() => {
                    copyText(u.profile!.whatsappNumber);
                    toast(`Nomor WhatsApp ${u.profile!.whatsappNumber} disalin.`, "info");
                  }}
                >
                  Salin WhatsApp
                </AdminButton>
              )}
              <AdminButton
                icon="lock"
                disabled={busy}
                onClick={() => setResetTarget({ id: u.id, name: displayName(u), email: u.email, whatsapp: u.profile?.whatsappNumber ?? null })}
              >
                Reset password
              </AdminButton>
              {u.status === "ACTIVE" ? (
                <AdminButton variant="danger" icon="lock" disabled={busy} onClick={() => setConfirm({ id: u.id, name: displayName(u), to: "SUSPENDED" })}>
                  Tangguhkan
                </AdminButton>
              ) : u.status !== "PENDING_VERIFICATION" ? (
                <AdminButton variant="primary" icon="refresh" disabled={busy} onClick={() => setConfirm({ id: u.id, name: displayName(u), to: "ACTIVE" })}>
                  Aktifkan kembali
                </AdminButton>
              ) : null}
            </>
          )
        }
      >
        {!u ? (
          detailError ? (
            <Note tone="warning">Gagal memuat detail: {detailError}</Note>
          ) : (
            <p className="text-sm text-ink-muted">Memuat detail peserta…</p>
          )
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-canvas p-4">
              <Avatar name={displayName(u)} size="lg" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="font-semibold tracking-tight">{displayName(u)}</span>
                <span className="flex flex-wrap gap-1.5">
                  <UserStatusPill status={u.status} />
                  {!u.emailVerifiedAt && u.status !== "PENDING_VERIFICATION" && <StatusPill status="PENDING" label="Email belum verifikasi" />}
                </span>
              </div>
              <div className="flex flex-col items-end text-right">
                <span className="tabular text-xl font-semibold tracking-tight">{open.points.toLocaleString("id-ID")}</span>
                <span className="text-xs text-ink-muted">poin</span>
              </div>
            </div>

            <Segmented<Tab>
              id="peserta-detail"
              label="Bagian detail peserta"
              value={tab}
              onChange={setTab}
              options={[
                { value: "profil", label: "Profil" },
                { value: "pendaftaran", label: "Pendaftaran", count: u.registrations.length },
                { value: "pembayaran", label: "Pembayaran", count: pays.length },
                { value: "ujian", label: "Sesi ujian", count: u.examSessions.length },
                { value: "sertifikat", label: "Sertifikat", count: u.certificates.length },
                { value: "poin", label: "Poin" },
              ]}
            />

            {tab === "profil" && (
              <>
                <Section title="Data profil">
                  {u.profile ? (
                    <KV
                      rows={[
                        ["Nama lengkap", u.profile.fullName],
                        ["Email", u.email],
                        ["WhatsApp", <span key="wa" className="tabular">{u.profile.whatsappNumber}</span>],
                        ["Sekolah / kampus", u.profile.schoolName],
                        ["Jenjang", `${u.profile.educationLevel?.name ?? "—"}${u.profile.grade ? ` · Kelas ${u.profile.grade}` : ""}`],
                        ["Tempat, tanggal lahir", `${u.profile.placeOfBirth ?? "—"}, ${u.profile.birthDate ? fmtDate(u.profile.birthDate) : "—"}`],
                        ["Alamat", u.profile.address],
                        ["Wali", u.profile.guardianName ?? "—"],
                        ["Email terverifikasi", u.emailVerifiedAt ? fmtDate(u.emailVerifiedAt, true) : "Belum"],
                        ["Akun dibuat", fmtDate(u.createdAt, true)],
                        ["Login terakhir", u.lastLoginAt ? fmtDate(u.lastLoginAt, true) : "Belum pernah"],
                      ]}
                    />
                  ) : (
                    <EmptyBlock icon="user" title="Profil belum dilengkapi" text={`Akun ${u.email} dibuat ${fmtDate(u.createdAt, true)}.`} />
                  )}
                </Section>
                <Section title="Riwayat status akun (audit log)">
                  {open.statusLog.length ? (
                    <Timeline
                      items={open.statusLog.map((l) => ({
                        at: l.createdAt,
                        status: l.afterData?.status
                          ? USER_STATUS[l.afterData.status as UserStatus]?.pill ?? l.afterData.status
                          : l.action === "USER.PASSWORD_RESET"
                            ? "Password direset"
                            : l.action,
                        by: l.actor?.name ?? "Sistem",
                        note: l.reason,
                      }))}
                    />
                  ) : (
                    <p className="text-sm text-ink-muted">Belum ada perubahan status oleh admin.</p>
                  )}
                </Section>
              </>
            )}

            {tab === "pendaftaran" &&
              (u.registrations.length ? (
                u.registrations.map((g) => (
                  <Section
                    key={g.id}
                    title={g.competition.name}
                    action={
                      <Link href="/admin/pendaftaran" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-blue-deep">
                        Kelola <Icon name="arrowRight" size={16} />
                      </Link>
                    }
                  >
                    <KV
                      rows={[
                        ["Jenis", <TypeBadge key="t" type={g.registrationType} />],
                        ["Status", <StatusPill key="s" status={g.status} />],
                        ["Jenjang", g.educationLevel.name],
                        ["Diajukan", g.submittedAt ? fmtDate(g.submittedAt, true) : "Belum diajukan"],
                        ["Aktif sejak", g.activatedAt ? fmtDate(g.activatedAt, true) : "—"],
                      ]}
                    />
                    {g.subjects.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {g.subjects.map((s) => (
                          <span key={s.id} className="rounded-full bg-brand-blue-soft px-3 py-1 text-xs font-medium text-brand-blue-deep">
                            {s.competitionSubject.subject.name}
                          </span>
                        ))}
                      </div>
                    )}
                    {g.reviewNote && <Note tone="warning">Catatan peninjauan: {g.reviewNote}</Note>}
                  </Section>
                ))
              ) : (
                <EmptyBlock icon="clipboard" title="Belum mendaftar event" text="Peserta belum membuat pendaftaran di event mana pun." />
              ))}

            {tab === "pembayaran" &&
              (pays.length ? (
                <Section
                  title="Tagihan"
                  action={
                    <Link href="/admin/pembayaran" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-blue-deep">
                      Kelola <Icon name="arrowRight" size={16} />
                    </Link>
                  }
                >
                  <ul className="flex flex-col gap-2.5">
                    {pays.map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-soft p-4">
                        <span className="flex size-10 items-center justify-center rounded-2xl bg-canvas">
                          <Icon name="qr" size={18} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{x.invoiceNumber}</span>
                          <span className="text-xs text-ink-muted">
                            {x.competition} · {x.purpose === "SUBJECT_ADDON" ? "Tambah mapel" : x.purpose === "EVALUATION_ACCESS" ? "Akses evaluasi" : "Pendaftaran"} · dibuat {fmtDate(x.createdAt, true)}
                            {x.paidAt ? ` · lunas ${fmtDate(x.paidAt, true)}` : ""}
                          </span>
                        </span>
                        <span className="tabular font-semibold">{rupiah(Number(x.amount))}</span>
                        <StatusPill status={x.status} label={PAYMENT_STATUS_LABEL[x.status]} />
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : (
                <EmptyBlock icon="card" title="Tidak ada pembayaran" text="Belum ada tagihan untuk peserta ini." />
              ))}

            {tab === "ujian" &&
              (u.examSessions.length ? (
                <Section title="Sesi ujian">
                  <ul className="flex flex-col gap-2.5">
                    {u.examSessions.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-soft p-4">
                        <span className="flex size-10 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue-deep">
                          <Icon name="clock" size={18} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{s.competitionSubject.subject.name}</span>
                          <span className="text-xs text-ink-muted">
                            Mulai {fmtDate(s.startedAt, true)}
                            {s.submittedAt ? ` · dikumpulkan ${fmtDate(s.submittedAt, true)}` : ""}
                          </span>
                        </span>
                        <StatusPill status={s.status} />
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : (
                <EmptyBlock icon="clock" title="Belum ada sesi ujian" text="Sesi ujian tercatat saat peserta mulai mengerjakan mapel." />
              ))}

            {tab === "sertifikat" &&
              (u.certificates.length ? (
                <Section title="Sertifikat">
                  <ul className="flex flex-col gap-2.5">
                    {u.certificates.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-soft p-4">
                        <Icon name="medal" size={18} className="text-brand-blue" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{c.certificateNumber}</span>
                          <span className="text-xs text-ink-muted">
                            {c.type}
                            {c.issuedAt ? ` · terbit ${fmtDate(c.issuedAt, true)}` : ""}
                          </span>
                        </span>
                        <StatusPill status={c.status} />
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : (
                <EmptyBlock icon="medal" title="Belum ada sertifikat" text="Sertifikat terbit setelah ujian selesai dan hasil diumumkan." />
              ))}

            {tab === "poin" && (
              <Section
                title="Riwayat poin loyalitas"
                action={
                  <Link href="/admin/loyalti" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-blue-deep">
                    Kelola <Icon name="arrowRight" size={16} />
                  </Link>
                }
              >
                {open.loyalty.length ? (
                  <ul className="flex flex-col divide-y divide-line-soft rounded-2xl border border-line-soft">
                    {open.loyalty.map((x) => (
                      <li key={x.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                        <Icon name="star" size={16} className="text-brand-blue" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span>{x.reason}</span>
                          <span className="tabular text-xs text-ink-muted">{fmtDate(x.createdAt, true)}</span>
                        </span>
                        <span className={x.delta >= 0 ? "tabular font-semibold text-success" : "tabular font-semibold text-danger"}>
                          {x.delta >= 0 ? "+" : ""}
                          {x.delta}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyBlock icon="star" title="Belum ada transaksi poin" />
                )}
              </Section>
            )}
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        danger={confirm?.to === "SUSPENDED"}
        requireReason
        title={confirm?.to === "SUSPENDED" ? `Tangguhkan ${confirm.name}?` : `Aktifkan kembali ${confirm?.name ?? "peserta"}?`}
        text={
          confirm?.to === "SUSPENDED"
            ? "Peserta tidak dapat login dan semua sesi aktifnya diakhiri. Data pendaftaran & pembayaran tetap tersimpan."
            : "Peserta dapat login kembali dan melanjutkan pendaftarannya."
        }
        confirmLabel={confirm?.to === "SUSPENDED" ? "Tangguhkan" : "Aktifkan"}
        onConfirm={(reason) => {
          if (confirm) void applyStatus(confirm, reason);
        }}
      />

      <ConfirmDialog
        open={!!resetTarget}
        onClose={() => setResetTarget(null)}
        danger
        requireReason
        title={`Reset password ${resetTarget?.name ?? "peserta"}?`}
        text="Sistem membuat password sementara baru dan semua sesi login peserta diakhiri; password lama tidak berlaku lagi. Pastikan permintaan benar dari pemilik akun (cocokkan email, nama lengkap, dan nomor WhatsApp)."
        confirmLabel="Reset password"
        onConfirm={(reason) => {
          if (resetTarget) void resetPassword(resetTarget, reason);
        }}
      />

      <TempPasswordDialog info={tempPassword} onClose={() => setTempPassword(null)} />
    </>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AdminButton,
  AdminStat,
  ConfirmDialog,
  DataTable,
  Field,
  RowAction,
  Segmented,
  SelectInput,
  SidePanel,
  StatusPill,
  TextArea,
  TextInput,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { TempPasswordDialog, postAdminJson, type TempPasswordInfo } from "@/components/admin/temp-password-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { Note, cx } from "@/components/ui/primitives";

/* ---------- Tipe data dari /api/admin/staff ---------- */

type Role = "SUPER_ADMIN" | "ADMIN" | "EXAMINER";
type Status = "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
type Staff = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: Status;
  lastLoginAt: string | null;
  createdAt: string;
  emailVerifiedAt: string | null;
  activeSessions: number;
  isSelf: boolean;
};
type Tab = "all" | Role;

const ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "EXAMINER"];
const ROLE_LABEL: Record<Role, string> = { SUPER_ADMIN: "Super Admin", ADMIN: "Panitia", EXAMINER: "Examiner" };
const ROLE_DESC: Record<Role, string> = {
  SUPER_ADMIN: "Akses penuh, termasuk pengguna staf, pengaturan sistem, dan audit log.",
  ADMIN: "Operasional event: master data, pendaftaran, pembayaran, pengumuman, merchandise, loyalti.",
  EXAMINER: "Penyusun soal. Bisa masuk panel admin, tetapi sebagian besar modul operasional tertutup.",
};
const STATUS_VIEW: Record<Status, { pill: string; label: string }> = {
  ACTIVE: { pill: "ACTIVE", label: "Aktif" },
  PENDING_VERIFICATION: { pill: "PENDING", label: "Belum verifikasi" },
  SUSPENDED: { pill: "SUSPENDED", label: "Ditangguhkan" },
  DEACTIVATED: { pill: "INACTIVE", label: "Nonaktif" },
};
const roleTone: Record<Role, string> = {
  SUPER_ADMIN: "bg-brand-navy text-white",
  ADMIN: "bg-brand-blue-soft text-brand-blue-deep",
  EXAMINER: "bg-brand-lime-soft text-brand-navy",
};

function RoleBadge({ role }: { role: Role }) {
  return <span className={cx("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", roleTone[role])}>{ROLE_LABEL[role]}</span>;
}

function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const initials = name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      className={cx(
        "flex flex-none items-center justify-center rounded-full bg-brand-blue-soft font-semibold text-brand-blue-deep",
        size === "lg" ? "size-14 text-lg" : "size-9 text-xs",
      )}
    >
      {initials || "?"}
    </span>
  );
}

type Pending = { kind: "status"; user: Staff; to: "ACTIVE" | "SUSPENDED" };

/** Super Admin tidak bisa dibuat langsung (lihat staffCreateSchema di server). */
type CreatableRole = Exclude<Role, "SUPER_ADMIN">;
const CREATABLE_ROLES: CreatableRole[] = ["ADMIN", "EXAMINER"];
const emptyDraft: { name: string; email: string; role: CreatableRole } = { name: "", email: "", role: "ADMIN" };

export function PenggunaClient() {
  const toast = useToast();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [roleDraft, setRoleDraft] = useState<{ role: Role; reason: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [createError, setCreateError] = useState("");
  const [tempPassword, setTempPassword] = useState<TempPasswordInfo | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setStaff((await adminFetch<{ staff: Staff[] }>("/api/admin/staff")).staff);
      setLoaded(true);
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

  const detail = staff.find((s) => s.id === detailId) ?? null;
  const count = (r: Role) => staff.filter((s) => s.role === r).length;
  const rows = tab === "all" ? staff : staff.filter((s) => s.role === tab);

  const patch = async (user: Staff, body: { role?: Role; status?: "ACTIVE" | "SUSPENDED"; reason: string }, ok: string) => {
    setBusy(true);
    try {
      await adminFetch(`/api/admin/staff/${user.id}`, "PATCH", body);
      toast(ok, "success");
      await load();
      return true;
    } catch (e) {
      toast(errorMessage(e), "danger");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const createStaff = async () => {
    if (busy) return;
    setBusy(true);
    setCreateError("");
    try {
      const res = await postAdminJson<{ user: { name: string; email: string; role: Role }; temporaryPassword: string }>("/api/admin/staff", {
        name: draft.name.trim(),
        email: draft.email.trim(),
        role: draft.role,
      });
      setCreateOpen(false);
      setDraft(emptyDraft);
      setTempPassword({
        title: `Akun ${ROLE_LABEL[res.user.role]} berhasil dibuat`,
        name: res.user.name,
        email: res.user.email,
        password: res.temporaryPassword,
        message:
          `Halo ${res.user.name}, akun staf Aksara Champion Anda (${ROLE_LABEL[res.user.role]}) sudah dibuat.\n\n` +
          `Masuk di halaman login dengan:\nEmail: ${res.user.email}\nPassword sementara: ${res.temporaryPassword}\n\n` +
          "Setelah masuk, segera ganti password ini lewat menu akun (pojok kanan atas) > Akun saya. Jangan bagikan password kepada siapa pun.",
        notice: (
          <Note>
            Minta staf segera mengganti password sementara ini setelah masuk, lewat menu akun (pojok kanan atas) atau menu samping{" "}
            <strong>Akun Saya</strong> (/admin/akun). Bila password ini bocor atau hilang sebelum diganti, tangguhkan akunnya.
          </Note>
        ),
      });
      toast(`Akun ${res.user.email} dibuat; tercatat di audit log.`, "success");
      await load();
    } catch (e) {
      setCreateError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const openDetail = (s: Staff) => {
    setDetailId(s.id);
    setRoleDraft({ role: s.role, reason: "" });
  };

  const columns: Column<Staff>[] = [
    {
      key: "name",
      header: "Pengguna",
      sortable: true,
      value: (s) => `${s.name} ${s.email}`,
      render: (s) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={s.name} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">
              {s.name}
              {s.isSelf && <span className="ml-1.5 text-xs font-normal text-ink-muted">(Anda)</span>}
            </span>
            <span className="truncate text-xs text-ink-muted">{s.email}</span>
          </span>
        </span>
      ),
    },
    { key: "role", header: "Peran", sortable: true, value: (s) => ROLE_LABEL[s.role], render: (s) => <RoleBadge role={s.role} /> },
    { key: "status", header: "Status", value: (s) => STATUS_VIEW[s.status].label, render: (s) => <StatusPill status={STATUS_VIEW[s.status].pill} label={STATUS_VIEW[s.status].label} /> },
    {
      key: "login",
      header: "Login terakhir",
      sortable: true,
      sortValue: (s) => (s.lastLoginAt ? Date.parse(s.lastLoginAt) : 0),
      value: (s) => (s.lastLoginAt ? fmtDate(s.lastLoginAt, true) : "Belum pernah"),
    },
    { key: "sessions", header: "Sesi aktif", align: "right", secondary: true, value: (s) => s.activeSessions, className: "tabular" },
    { key: "created", header: "Dibuat", secondary: true, sortable: true, sortValue: (s) => Date.parse(s.createdAt), value: (s) => fmtDate(s.createdAt) },
  ];

  return (
    <>
      <PageHeader title="Pengguna Staf" subtitle="Akun Super Admin, Panitia, dan Examiner beserta perannya." showBack={false}>
        <AdminButton
          variant="primary"
          icon="plus"
          onClick={() => {
            setCreateError("");
            setCreateOpen(true);
          }}
        >
          Tambah staf
        </AdminButton>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan staf" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Total staf" value={loaded ? staff.length : "…"} hint={`${staff.filter((s) => s.status === "ACTIVE").length} aktif`} icon="user" tone="blue" />
        <AdminStat label="Super Admin" value={loaded ? count("SUPER_ADMIN") : "…"} icon="shield" tone="navy" />
        <AdminStat label="Panitia" value={loaded ? count("ADMIN") : "…"} icon="clipboard" tone="green" />
        <AdminStat label="Examiner" value={loaded ? count("EXAMINER") : "…"} icon="book" tone="lime" />
      </section>

      <Note>
        Tambah akun Panitia atau Examiner lewat tombol <strong>Tambah staf</strong>; sistem membuat password sementara yang ditampilkan sekali
        untuk dikirim ke staf lewat WhatsApp pribadi. Super Admin baru dibuat dengan menaikkan peran akun yang sudah ada. Anda juga dapat mengubah
        peran dan menangguhkan/mengaktifkan akun — setiap perubahan wajib alasan dan tercatat di audit log.
      </Note>

      <Segmented
        id="staf-role"
        label="Peran"
        value={tab}
        onChange={setTab}
        options={[
          { value: "all", label: "Semua", count: staff.length },
          ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r], count: count(r) })),
        ]}
      />

      {error ? (
        <Note tone="warning">
          Gagal memuat pengguna staf: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getKey={(s) => s.id}
          searchText={(s) => `${s.name} ${s.email}`}
          searchPlaceholder="Cari nama atau email…"
          emptyText={loading ? "Memuat pengguna staf…" : "Belum ada akun staf"}
          onRowClick={openDetail}
          rowActions={(s) => <RowAction icon="eye" label={`Detail ${s.name}`} onClick={() => openDetail(s)} />}
          exportName="pengguna-staf"
        />
      )}

      <SidePanel
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.name ?? ""}
        subtitle={detail?.email}
        footer={
          detail &&
          !detail.isSelf && (
            <>
              {detail.status === "ACTIVE" ? (
                <AdminButton variant="danger" icon="lock" disabled={busy} onClick={() => setPending({ kind: "status", user: detail, to: "SUSPENDED" })}>
                  Tangguhkan akun
                </AdminButton>
              ) : (
                <AdminButton icon="refresh" disabled={busy} onClick={() => setPending({ kind: "status", user: detail, to: "ACTIVE" })}>
                  Aktifkan akun
                </AdminButton>
              )}
            </>
          )
        }
      >
        {detail && roleDraft && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-4 rounded-[24px] bg-canvas p-4">
              <Avatar name={detail.name} size="lg" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="flex flex-wrap gap-1.5">
                  <RoleBadge role={detail.role} />
                  <StatusPill status={STATUS_VIEW[detail.status].pill} label={STATUS_VIEW[detail.status].label} />
                </span>
                <span className="text-xs text-ink-muted">
                  Login terakhir {detail.lastLoginAt ? fmtDate(detail.lastLoginAt, true) : "belum pernah"} · {detail.activeSessions} sesi aktif
                </span>
              </div>
            </div>

            {detail.isSelf ? (
              <Note>Ini akun Anda sendiri. Peran dan status akun sendiri tidak dapat diubah dari sini.</Note>
            ) : (
              <section className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold tracking-tight">Ubah peran</h3>
                <Field label="Peran" hint={ROLE_DESC[roleDraft.role]}>
                  {(id) => (
                    <SelectInput
                      id={id}
                      value={roleDraft.role}
                      onChange={(e) => setRoleDraft({ ...roleDraft, role: e.target.value as Role })}
                      options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
                    />
                  )}
                </Field>
                {roleDraft.role !== detail.role && (
                  <>
                    <Field label="Alasan (wajib, tercatat di audit log)">
                      {(id) => <TextArea id={id} rows={2} value={roleDraft.reason} onChange={(e) => setRoleDraft({ ...roleDraft, reason: e.target.value })} />}
                    </Field>
                    <AdminButton
                      variant="primary"
                      icon="check"
                      disabled={busy || roleDraft.reason.trim().length < 5}
                      onClick={() =>
                        void patch(detail, { role: roleDraft.role, reason: roleDraft.reason.trim() }, `${detail.name} kini ${ROLE_LABEL[roleDraft.role]}`).then(
                          (ok) => ok && setRoleDraft({ role: roleDraft.role, reason: "" }),
                        )
                      }
                    >
                      Simpan peran {ROLE_LABEL[roleDraft.role]}
                    </AdminButton>
                  </>
                )}
              </section>
            )}

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold tracking-tight">Akun</h3>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {[
                  ["Dibuat", fmtDate(detail.createdAt, true)],
                  ["Email terverifikasi", detail.emailVerifiedAt ? fmtDate(detail.emailVerifiedAt, true) : "Belum"],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-0.5">
                    <dt className="text-xs text-ink-muted">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        )}
      </SidePanel>

      <SidePanel
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tambah staf"
        subtitle="Password sementara dibuat otomatis oleh sistem."
        footer={
          <>
            <AdminButton onClick={() => setCreateOpen(false)}>Batal</AdminButton>
            <AdminButton
              variant="primary"
              icon="check"
              disabled={busy || draft.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(draft.email.trim())}
              onClick={() => void createStaff()}
            >
              {busy ? "Membuat…" : "Buat akun"}
            </AdminButton>
          </>
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void createStaff();
          }}
        >
          <Field label="Nama lengkap">
            {(id) => <TextInput id={id} value={draft.name} maxLength={100} autoComplete="off" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
          </Field>
          <Field label="Email" hint="Dipakai untuk masuk. Tidak boleh sama dengan akun lain (staf maupun peserta).">
            {(id) => (
              <TextInput
                id={id}
                type="email"
                value={draft.email}
                maxLength={254}
                autoComplete="off"
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              />
            )}
          </Field>
          <Field label="Peran" hint={ROLE_DESC[draft.role]}>
            {(id) => (
              <SelectInput
                id={id}
                value={draft.role}
                onChange={(e) => setDraft({ ...draft, role: e.target.value as CreatableRole })}
                options={CREATABLE_ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
              />
            )}
          </Field>
          {createError && <Note tone="warning">{createError}</Note>}
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </SidePanel>

      <TempPasswordDialog info={tempPassword} onClose={() => setTempPassword(null)} />

      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        danger={pending?.to === "SUSPENDED"}
        requireReason
        title={pending?.to === "SUSPENDED" ? `Tangguhkan ${pending.user.name}?` : `Aktifkan ${pending?.user.name ?? "akun"}?`}
        text={pending?.to === "SUSPENDED" ? "Akun tidak dapat login dan semua sesi aktifnya diakhiri." : "Akun dapat login kembali dengan perannya saat ini."}
        confirmLabel={pending?.to === "SUSPENDED" ? "Tangguhkan" : "Aktifkan"}
        onConfirm={(reason) => {
          if (!pending) return;
          void patch(
            pending.user,
            { status: pending.to, reason },
            pending.to === "SUSPENDED" ? `${pending.user.name} ditangguhkan; sesi login diakhiri` : `${pending.user.name} diaktifkan kembali`,
          );
        }}
      />
    </>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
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
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Note } from "@/components/ui/primitives";
import {
  EVENT,
  NOW_ISO,
  addMinutes,
  examSessionsFor,
  levelLabel,
  levelOptions,
  participants as initialParticipants,
  payments,
  pointsFor,
  registrations,
  type Participant,
} from "@/lib/sample/admin-data/peserta";
import {
  ADMIN_ACTOR,
  Avatar,
  EmptyBlock,
  KV,
  Section,
  Timeline,
  TypeBadge,
  copyText,
  downloadCsv,
  nowIso,
} from "./parts";

type Tab = "profil" | "pendaftaran" | "pembayaran" | "ujian" | "sertifikat" | "poin";
type View = "ALL" | "ACTIVE" | "INACTIVE";

const regOf = (p: Participant) => registrations.find((r) => r.participantId === p.id);
const payOf = (p: Participant) => payments.filter((x) => x.participantId === p.id);

const provinces = [...new Set(initialParticipants.map((p) => p.province))].sort((a, b) => a.localeCompare(b, "id"));
const weekAgo = addMinutes(NOW_ISO, -7 * 24 * 60);

const regStatusLabel = (p: Participant) => {
  const r = regOf(p);
  return r ? r.status : "NONE";
};

export function PesertaClient() {
  const toast = useToast();
  const [list, setList] = useState<Participant[]>(initialParticipants);
  const [view, setView] = useState<View>("ALL");
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("profil");
  const [confirm, setConfirm] = useState<{ ids: string[]; to: "ACTIVE" | "INACTIVE"; clear?: () => void } | null>(null);
  const [resentVerify, setResentVerify] = useState(false);

  const open = list.find((p) => p.id === openId) ?? null;
  const shown = view === "ALL" ? list : list.filter((p) => p.status === view);

  const activeRegs = registrations.filter((r) => r.status === "ACTIVE");
  const unverified = list.filter((p) => !p.emailVerified);
  const newThisWeek = list.filter((p) => p.registeredAt >= weekAgo).length;

  const openDetail = (p: Participant, t: Tab = "profil") => {
    setOpenId(p.id);
    setTab(t);
  };

  const applyStatus = (ids: string[], to: "ACTIVE" | "INACTIVE", reason: string) => {
    const at = nowIso();
    setList((l) =>
      l.map((p) =>
        ids.includes(p.id) && p.status !== to
          ? { ...p, status: to, statusLog: [...p.statusLog, { at, status: to, by: ADMIN_ACTOR, note: reason }] }
          : p,
      ),
    );
    const names = ids.length === 1 ? list.find((p) => p.id === ids[0])?.name : `${ids.length} peserta`;
    toast(
      to === "INACTIVE" ? `${names} dinonaktifkan. Sesi login diakhiri & tercatat di audit log.` : `${names} diaktifkan kembali.`,
      to === "INACTIVE" ? "warning" : "success",
    );
  };

  const exportRows = (rows: Participant[], name: string) => {
    downloadCsv(
      name,
      ["ID", "Nama", "Email", "WhatsApp", "Sekolah", "Kota", "Provinsi", "Jenjang", "Status akun", "Jenis", "Status pendaftaran", "Tanggal daftar"],
      rows.map((p) => {
        const r = regOf(p);
        return [p.id, p.name, p.email, p.whatsapp, p.school, p.city, p.province, levelLabel[p.level], p.status, r?.type ?? "-", r?.status ?? "-", p.registeredAt];
      }),
    );
    toast(`${rows.length} data peserta diekspor ke ${name}.csv`);
  };

  // Urutan sort: jenjang mengikuti hierarki pendidikan; status pendaftaran mengikuti alur pendaftaran.
  const levelRank = (level: string) => Object.keys(levelLabel).indexOf(level);
  const regOrder = ["DRAFT", "PENDING_REVIEW", "AWAITING_PAYMENT", "ACTIVE", "REJECTED", "CANCELLED"];
  const columns: Column<Participant>[] = [
    {
      key: "name",
      header: "Peserta",
      sortable: true,
      render: (p) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={p.name} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{p.name}</span>
            <span className="truncate text-xs text-ink-muted">{p.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: "whatsapp",
      header: "WhatsApp",
      sortable: true,
      secondary: true,
      className: "tabular whitespace-nowrap",
      sortValue: (p) => Number(p.whatsapp.replace(/\D/g, "")) || 0,
    },
    {
      key: "school",
      header: "Sekolah",
      sortable: true,
      render: (p) => (
        <span className="flex min-w-0 flex-col">
          <span>{p.school}</span>
          <span className="text-xs text-ink-muted">
            {p.city}, {p.province}
          </span>
        </span>
      ),
    },
    {
      key: "level",
      header: "Jenjang",
      sortable: true,
      value: (p) => levelLabel[p.level],
      sortValue: (p) => levelRank(p.level),
      className: "whitespace-nowrap",
    },
    {
      key: "reg",
      header: "Pendaftaran",
      sortable: true,
      sortValue: (p) => {
        const r = regOf(p);
        return r ? regOrder.indexOf(r.status) + 1 : 0;
      },
      value: (p) => {
        const r = regOf(p);
        return r ? `${r.type} ${r.status}` : "Belum mendaftar";
      },
      render: (p) => {
        const r = regOf(p);
        return r ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <TypeBadge type={r.type} />
            <StatusPill status={r.status} />
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Belum mendaftar</span>
        );
      },
    },
    { key: "status", header: "Status akun", sortable: true, sortValue: (p) => (p.status === "ACTIVE" ? 1 : 2), render: (p) => <StatusPill status={p.status} /> },
    {
      key: "registeredAt",
      header: "Tanggal daftar",
      sortable: true,
      sortValue: (p) => Date.parse(p.registeredAt) || 0,
      secondary: true,
      render: (p) => <span className="tabular whitespace-nowrap">{fmtDate(p.registeredAt)}</span>,
    },
  ];

  const reg = open ? regOf(open) : undefined;
  const pays = open ? payOf(open) : [];
  const sessions = examSessionsFor(reg);
  const points = open ? pointsFor(open, reg) : [];

  return (
    <>
      <PageHeader
        title="Peserta"
        subtitle={`Data akun peserta ${EVENT.name}. Cari, tinjau detail, dan kelola status akun.`}
        showBack={false}
      >
        <AdminButton
          icon="mail"
          disabled={resentVerify || unverified.length === 0}
          onClick={() => {
            setResentVerify(true);
            toast(`Email verifikasi dikirim ulang ke ${unverified.length} peserta yang belum verifikasi.`, "info");
          }}
        >
          {resentVerify ? "Verifikasi terkirim" : `Kirim ulang verifikasi (${unverified.length})`}
        </AdminButton>
        <AdminButton variant="primary" icon="download" onClick={() => exportRows(shown, "peserta-aksara-champion")}>
          Ekspor peserta
        </AdminButton>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Total peserta" value={list.length} hint={`+${newThisWeek} dalam 7 hari terakhir`} icon="user" tone="blue" />
        <AdminStat
          label="Pendaftaran aktif"
          value={activeRegs.length}
          icon="check"
          tone="green"
          href="/admin/pendaftaran"
        />
        <AdminStat
          label="Belum mendaftar event"
          value={list.filter((p) => !regOf(p)).length}
          hint="Akun aktif tanpa pendaftaran"
          icon="clipboard"
          tone="amber"
        />
        <AdminStat label="Akun nonaktif" value={list.filter((p) => p.status === "INACTIVE").length} hint="Tidak dapat login" icon="lock" tone="red" />
      </div>

      <Segmented<View>
        id="peserta-view"
        label="Status akun"
        value={view}
        onChange={setView}
        options={[
          { value: "ALL", label: "Semua", count: list.length },
          { value: "ACTIVE", label: "Aktif", count: list.filter((p) => p.status === "ACTIVE").length },
          { value: "INACTIVE", label: "Nonaktif", count: list.filter((p) => p.status === "INACTIVE").length },
        ]}
      />

      <DataTable<Participant>
        rows={shown}
        columns={columns}
        getKey={(p) => p.id}
        searchText={(p) => `${p.name} ${p.email} ${p.whatsapp} ${p.school} ${p.city} ${p.id}`}
        searchPlaceholder="Cari nama, email, WhatsApp, sekolah…"
        filters={[
          { key: "level", label: "Jenjang", options: levelOptions, get: (p) => p.level },
          {
            key: "reg",
            label: "Pendaftaran",
            options: [
              { value: "ACTIVE", label: "Aktif" },
              { value: "PENDING_REVIEW", label: "Menunggu tinjauan" },
              { value: "AWAITING_PAYMENT", label: "Menunggu bayar" },
              { value: "REJECTED", label: "Ditolak" },
              { value: "DRAFT", label: "Draf" },
              { value: "CANCELLED", label: "Dibatalkan" },
              { value: "NONE", label: "Belum mendaftar" },
            ],
            get: regStatusLabel,
          },
          { key: "prov", label: "Provinsi", options: provinces.map((v) => ({ value: v, label: v })), get: (p) => p.province },
        ]}
        pageSize={12}
        emptyText="Tidak ada peserta sesuai filter"
        exportName="peserta-tabel"
        onRowClick={(p) => openDetail(p)}
        rowActions={(p) => (
          <>
            <RowAction icon="eye" label={`Lihat detail ${p.name}`} onClick={() => openDetail(p)} />
            {p.status === "ACTIVE" ? (
              <RowAction icon="lock" label={`Nonaktifkan ${p.name}`} tone="danger" onClick={() => setConfirm({ ids: [p.id], to: "INACTIVE" })} />
            ) : (
              <RowAction icon="refresh" label={`Aktifkan ${p.name}`} onClick={() => setConfirm({ ids: [p.id], to: "ACTIVE" })} />
            )}
          </>
        )}
        selectable
        bulkActions={(sel, clear) => (
          <>
            <AdminButton
              variant="secondary"
              icon="download"
              className="min-h-10 border-white/20 bg-white/10 text-white hover:bg-white/20"
              onClick={() => {
                exportRows(sel, "peserta-terpilih");
                clear();
              }}
            >
              Ekspor terpilih
            </AdminButton>
            <AdminButton
              variant="danger"
              icon="lock"
              className="min-h-10"
              onClick={() => setConfirm({ ids: sel.filter((p) => p.status === "ACTIVE").map((p) => p.id), to: "INACTIVE", clear })}
            >
              Nonaktifkan
            </AdminButton>
          </>
        )}
      />

      <p className="text-xs text-ink-muted">Data contoh — perubahan hanya tersimpan di tampilan ini (belum tersambung ke API-ADM-02/03).</p>

      {/* Detail peserta */}
      <SidePanel
        open={!!open}
        onClose={() => setOpenId(null)}
        wide
        title={open?.name ?? ""}
        subtitle={open ? `${open.id} · ${levelLabel[open.level]} · ${open.school}` : undefined}
        footer={
          open && (
            <>
              <AdminButton
                icon="chat"
                onClick={() => {
                  copyText(open.whatsapp);
                  toast(`Nomor WhatsApp ${open.whatsapp} disalin.`, "info");
                }}
              >
                Salin WhatsApp
              </AdminButton>
              <AdminButton
                icon="mail"
                onClick={() => toast(`Tautan reset kata sandi dikirim ke ${open.email}.`, "info")}
              >
                Kirim reset sandi
              </AdminButton>
              {open.status === "ACTIVE" ? (
                <AdminButton variant="danger" icon="lock" onClick={() => setConfirm({ ids: [open.id], to: "INACTIVE" })}>
                  Nonaktifkan
                </AdminButton>
              ) : (
                <AdminButton variant="primary" icon="refresh" onClick={() => setConfirm({ ids: [open.id], to: "ACTIVE" })}>
                  Aktifkan
                </AdminButton>
              )}
            </>
          )
        }
      >
        {open && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-canvas p-4">
              <Avatar name={open.name} size="lg" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="font-semibold tracking-tight">{open.name}</span>
                <span className="flex flex-wrap gap-1.5">
                  <StatusPill status={open.status} />
                  {reg && <TypeBadge type={reg.type} />}
                  {reg && <StatusPill status={reg.status} />}
                  {!open.emailVerified && <StatusPill status="PENDING" label="Email belum verifikasi" />}
                </span>
              </div>
              <div className="flex flex-col items-end text-right">
                <span className="tabular text-xl font-semibold tracking-tight">{points.reduce((s, x) => s + x.points, 0)}</span>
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
                { value: "pendaftaran", label: "Pendaftaran" },
                { value: "pembayaran", label: "Pembayaran", count: pays.length },
                { value: "ujian", label: "Sesi ujian", count: sessions.length },
                { value: "sertifikat", label: "Sertifikat" },
                { value: "poin", label: "Poin" },
              ]}
            />

            {tab === "profil" && (
              <>
                <Section title="Data profil">
                  <KV
                    rows={[
                      ["Nama lengkap", open.name],
                      ["Jenis kelamin", open.gender === "L" ? "Laki-laki" : "Perempuan"],
                      ["Email", open.email],
                      ["WhatsApp", <span key="wa" className="tabular">{open.whatsapp}</span>],
                      ["Sekolah / kampus", open.school],
                      ["Kota / provinsi", `${open.city}, ${open.province}`],
                      ["Jenjang", levelLabel[open.level]],
                      ["Email terverifikasi", open.emailVerified ? "Ya" : "Belum"],
                      ["Tanggal daftar", fmtDate(open.registeredAt, true)],
                      ["Login terakhir", fmtDate(open.lastLoginAt, true)],
                    ]}
                  />
                </Section>
                <Section title="Riwayat status akun">
                  <Timeline items={open.statusLog} />
                </Section>
              </>
            )}

            {tab === "pendaftaran" &&
              (reg ? (
                <>
                  <Section
                    title={EVENT.name}
                    action={
                      <Link href="/admin/pendaftaran" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-blue-deep">
                        Kelola <Icon name="arrowRight" size={16} />
                      </Link>
                    }
                  >
                    <KV
                      rows={[
                        ["No. pendaftaran", reg.id],
                        ["Jenis", <TypeBadge key="t" type={reg.type} />],
                        ["Status", <StatusPill key="s" status={reg.status} />],
                        ["Diajukan", reg.submittedAt ? fmtDate(reg.submittedAt, true) : "Belum diajukan"],
                      ]}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {reg.subjects.map((s) => (
                        <span key={s} className="rounded-full bg-brand-blue-soft px-3 py-1 text-xs font-medium text-brand-blue-deep">
                          {s}
                        </span>
                      ))}
                    </div>
                    {reg.rejectReason && <Note tone="warning">Alasan penolakan: {reg.rejectReason}</Note>}
                  </Section>
                  <Section title="Riwayat pendaftaran">
                    <Timeline items={reg.history} />
                  </Section>
                </>
              ) : (
                <EmptyBlock
                  icon="clipboard"
                  title="Belum mendaftar event"
                  text={`Peserta belum memilih mapel di ${EVENT.name}. Pendaftaran ditutup 20 Des 2026.`}
                  action={
                    <AdminButton icon="send" onClick={() => toast(`Pengingat pendaftaran dikirim ke ${open.name}.`, "info")}>
                      Kirim pengingat
                    </AdminButton>
                  }
                />
              ))}

            {tab === "pembayaran" &&
              (pays.length ? (
                <Section
                  title="Tagihan VIP (QRIS)"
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
                          <span className="font-medium">{x.reference}</span>
                          <span className="text-xs text-ink-muted">
                            {x.invoice} · dibuat {fmtDate(x.createdAt, true)}
                            {x.paidAt ? ` · lunas ${fmtDate(x.paidAt, true)}` : ""}
                          </span>
                        </span>
                        <span className="tabular font-semibold">{rupiah(x.amount)}</span>
                        <StatusPill status={x.status} />
                        {x.anomaly && !x.anomaly.resolved && <StatusPill status="ANOMALY" />}
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : (
                <EmptyBlock
                  icon="card"
                  title="Tidak ada pembayaran"
                  text={reg?.type === "FREE" ? "Peserta memakai pendaftaran Gratis — tidak ada tagihan." : "Belum ada tagihan VIP."}
                />
              ))}

            {tab === "ujian" &&
              (sessions.length ? (
                <Section title={`Jadwal ujian · ${EVENT.examDays}`}>
                  <ul className="flex flex-col gap-2.5">
                    {sessions.map((s) => (
                      <li key={s.subject} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-soft p-4">
                        <span className="flex size-10 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue-deep">
                          <Icon name="clock" size={18} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{s.subject}</span>
                          <span className="text-xs text-ink-muted">
                            {s.window} · {s.questions} soal · {s.durationMinutes} menit
                          </span>
                        </span>
                        <StatusPill status={s.status} />
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : (
                <EmptyBlock
                  icon="clock"
                  title="Belum ada sesi ujian"
                  text="Sesi ujian dibuat untuk tiap mapel setelah pendaftaran berstatus Aktif."
                />
              ))}

            {tab === "sertifikat" && (
              <EmptyBlock
                icon="medal"
                title="Belum ada sertifikat"
                text={
                  sessions.length
                    ? `Sertifikat ${sessions.length} mapel terbit setelah ujian ${EVENT.examDays} selesai dan hasil diumumkan.`
                    : "Sertifikat hanya untuk peserta dengan pendaftaran aktif yang menyelesaikan ujian."
                }
              />
            )}

            {tab === "poin" && (
              <Section title="Riwayat poin loyalitas">
                <ul className="flex flex-col divide-y divide-line-soft rounded-2xl border border-line-soft">
                  {points.map((x) => (
                    <li key={x.label} className="flex items-center gap-3 px-4 py-3 text-sm">
                      <Icon name="star" size={16} className="text-brand-blue" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span>{x.label}</span>
                        <span className="tabular text-xs text-ink-muted">{fmtDate(x.at, true)}</span>
                      </span>
                      <span className="tabular font-semibold text-success">+{x.points}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        danger={confirm?.to === "INACTIVE"}
        requireReason
        title={
          confirm?.to === "INACTIVE"
            ? confirm.ids.length > 1
              ? `Nonaktifkan ${confirm.ids.length} peserta?`
              : "Nonaktifkan peserta?"
            : "Aktifkan kembali peserta?"
        }
        text={
          confirm?.to === "INACTIVE"
            ? "Peserta tidak dapat login dan sesi aktifnya diakhiri. Data pendaftaran & pembayaran tetap tersimpan."
            : "Peserta dapat login kembali dan melanjutkan pendaftarannya."
        }
        confirmLabel={confirm?.to === "INACTIVE" ? "Nonaktifkan" : "Aktifkan"}
        onConfirm={(reason) => {
          if (!confirm) return;
          if (confirm.ids.length === 0) {
            toast("Tidak ada peserta aktif di pilihan.", "warning");
          } else {
            applyStatus(confirm.ids, confirm.to, reason);
          }
          confirm.clear?.();
        }}
      />
    </>
  );
}

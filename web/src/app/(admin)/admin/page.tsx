import type { Metadata } from "next";
import { WibClock } from "@/components/layout/wib-clock";
import { PageHeader } from "@/components/layout/page-header";
import { Badge, Card, cx } from "@/components/ui/primitives";
import {
  recentRegistrations,
  type RecentRegistration,
} from "@/lib/sample/admin";
import { AdminDashboard } from "./admin-dashboard";
import { AdminStat } from "@/components/admin/kit";
import { Icon, type IconName } from "@/components/ui/icon";
import Link from "next/link";

export const metadata: Metadata = { title: "Dashboard Admin" };

const statusTone: Record<
  RecentRegistration["status"],
  "green" | "amber" | "blue" | "red"
> = {
  Aktif: "green",
  "Menunggu bayar": "amber",
  Ditinjau: "blue",
  Ditolak: "red",
};

export default async function AdminPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Pantau pendaftaran, pembayaran, dan peserta per hari, minggu, atau bulan."
        showSearch={false}
        showBack={false}
      >
        <WibClock />
      </PageHeader>

      <OpsOverview />

      <AdminDashboard />

      <Card className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">
            Pendaftaran terbaru
          </h2>
          <Link
            href="/admin/pendaftaran"
            className="text-sm font-medium text-brand-blue-deep hover:text-ink"
          >
            Lihat semua
          </Link>
        </div>

        {/* HP: daftar kartu */}
        <ul className="flex flex-col gap-2 md:hidden">
          {recentRegistrations.map((r) => (
            <li
              key={r.name}
              className="flex flex-col gap-1.5 rounded-2xl border border-line-soft p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold">{r.name}</span>
                <Badge tone={statusTone[r.status]}>{r.status}</Badge>
              </div>
              <span className="text-xs text-ink-muted">
                {r.level} · {r.type} · {r.time}
              </span>
            </li>
          ))}
        </ul>

        {/* Tablet & desktop: tabel */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="sr-only">Enam pendaftaran terbaru</caption>
            <thead>
              <tr className="border-b border-line text-xs text-ink-muted">
                <th scope="col" className="p-3 font-semibold">
                  Nama
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Jenjang
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Jenis
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Status
                </th>
                <th scope="col" className="p-3 text-right font-semibold">
                  Waktu
                </th>
              </tr>
            </thead>
            <tbody>
              {recentRegistrations.map((r) => (
                <tr
                  key={r.name}
                  className="border-b border-line-soft last:border-0"
                >
                  <th scope="row" className="p-3 font-bold">
                    {r.name}
                  </th>
                  <td className="p-3">{r.level}</td>
                  <td className="p-3">
                    <span
                      className={cx(
                        "font-semibold",
                        r.type === "VIP"
                          ? "text-brand-blue-deep"
                          : "text-ink-muted",
                      )}
                    >
                      {r.type}
                    </span>
                  </td>
                  <td className="p-3">
                    <Badge tone={statusTone[r.status]}>{r.status}</Badge>
                  </td>
                  <td className="tabular p-3 text-right text-ink-muted">
                    {r.time}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-xs text-ink-muted">
        Data contoh — terhubung ke database pada modul Admin (Phase berikutnya).
      </p>
    </>
  );
}

/* ---------- UI-ADM-01: ringkasan operasional + pintasan tugas (data demo) ---------- */

const tasks: {
  href: string;
  icon: IconName;
  title: string;
  meta: string;
  tone: "amber" | "red" | "blue";
}[] = [
  {
    href: "/admin/pendaftaran",
    icon: "clipboard",
    title: "Tinjau 14 pendaftaran gratis",
    meta: "PENDING_REVIEW · terlama 2 hari",
    tone: "amber",
  },
  {
    href: "/admin/pembayaran",
    icon: "warning",
    title: "3 pembayaran anomali",
    meta: "Nominal tidak cocok · perlu rekonsiliasi",
    tone: "red",
  },
  {
    href: "/admin/bank-soal",
    icon: "lock",
    title: "Kunci paket soal Biologi & B. Inggris",
    meta: "2 dari 5 paket belum terkunci",
    tone: "amber",
  },
  {
    href: "/admin/sertifikat",
    icon: "card",
    title: "Sertifikat November tertunda",
    meta: "48 menunggu dibuat ulang",
    tone: "blue",
  },
];

function OpsOverview() {
  return (
    <section aria-labelledby="ops-title" className="flex flex-col gap-4">
      <h2 id="ops-title" className="sr-only">
        Ringkasan operasional
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat
          href="/admin/peserta"
          icon="user"
          tone="blue"
          label="Peserta terdaftar"
          value="1.284"
          hint="+86 minggu ini"
        />
        <AdminStat
          href="/admin/pendaftaran"
          icon="clipboard"
          tone="amber"
          label="Menunggu tinjauan"
          value="14"
          hint="Pendaftaran gratis"
        />
        <AdminStat
          href="/admin/pembayaran"
          icon="qr"
          tone="green"
          label="Pembayaran lunas"
          value="912"
          hint="27 menunggu · 3 anomali"
        />
        <AdminStat
          href="/admin/ujian"
          icon="clock"
          tone="navy"
          label="Ujian terdekat"
          value="27 Des"
          hint="Matematika · 08.00 WIB"
        />
        <AdminStat
          href="/admin/bank-soal"
          icon="lock"
          tone="lime"
          label="Paket soal terkunci"
          value="3/5"
          hint="2 belum siap"
        />
        <AdminStat
          href="/admin/ujian"
          icon="wifi"
          tone="blue"
          label="Sesi aktif"
          value="0"
          hint="Hari ujian belum mulai"
        />
        <AdminStat
          href="/admin/laporan"
          icon="refresh"
          tone="red"
          label="Job gagal"
          value="1"
          hint="Ekspor laporan · coba ulang"
        />
        <AdminStat
          href="/admin/sertifikat"
          icon="card"
          tone="amber"
          label="Sertifikat tertunda"
          value="48"
          hint="Event November"
        />
      </div>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">
            Perlu tindakan
          </h2>
          <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
            {tasks.length} tugas
          </span>
        </div>
        <ul className="grid gap-2.5 md:grid-cols-2">
          {tasks.map((t) => (
            <li key={t.title}>
              <Link
                href={t.href}
                className="group flex items-center gap-3.5 rounded-2xl bg-canvas p-3.5 transition hover:bg-line-soft"
              >
                <span
                  className={cx(
                    "flex size-11 flex-none items-center justify-center rounded-2xl",
                    t.tone === "red" && "bg-danger-soft text-danger",
                    t.tone === "amber" && "bg-warning-soft text-warning",
                    t.tone === "blue" &&
                      "bg-brand-blue-soft text-brand-blue-deep",
                  )}
                >
                  <Icon name={t.icon} size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{t.title}</span>
                  <span className="truncate text-xs text-ink-muted">
                    {t.meta}
                  </span>
                </span>
                <Icon
                  name="chevronRight"
                  size={18}
                  className="text-ink-muted transition group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { WibClock } from "@/components/layout/wib-clock";
import { PageHeader } from "@/components/layout/page-header";
import { Card, cx } from "@/components/ui/primitives";
import { AdminStat, StatusPill } from "@/components/admin/kit";
import { Icon, type IconName } from "@/components/ui/icon";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { db } from "@/server/db";
import { EventRegistrationChart } from "./event-registration-chart";

export const metadata: Metadata = { title: "Dashboard Admin" };
export const dynamic = "force-dynamic";

const fmtShort = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(d);
const fmtDay = (d: Date) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(d);
const fmtTime = (d: Date) => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(d);
const num = (n: number) => new Intl.NumberFormat("id-ID").format(n);

/** UI-ADM-01 Dashboard: semua angka dibaca langsung dari database. */
export default async function AdminPage() {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const [
    participants,
    participantsWeek,
    pendingReview,
    awaitingPayment,
    paymentsToVerify,
    expiredCases,
    activeRegistrations,
    liveEvents,
    draftEvents,
    nextExam,
    recent,
  ] = await Promise.all([
    db.user.count({ where: { role: "PARTICIPANT" } }),
    db.user.count({ where: { role: "PARTICIPANT", createdAt: { gte: weekAgo } } }),
    db.registration.count({ where: { status: "PENDING_REVIEW" } }),
    db.registration.count({ where: { status: "AWAITING_PAYMENT" } }),
    db.payment.count({ where: { status: "PENDING_VERIFICATION" } }),
    db.paymentExpiryCase.count({ where: { status: "AWAITING_REVIEW" } }),
    db.registration.count({ where: { status: "ACTIVE" } }),
    db.competition.findMany({
      where: { ...excludeDemoCompetitions, status: "PUBLISHED", registrationOpenAt: { lte: now }, registrationCloseAt: { gt: now } },
      select: { id: true, name: true, registrationCloseAt: true, _count: { select: { registrations: true } } },
      orderBy: { registrationCloseAt: "asc" },
    }),
    db.competition.count({ where: { status: "DRAFT" } }),
    db.competitionSubject.findFirst({
      where: { windowStartAt: { gt: now }, competition: { status: { in: ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING"] } } },
      orderBy: { windowStartAt: "asc" },
      select: { windowStartAt: true, subject: { select: { name: true, educationLevel: { select: { name: true } } } }, competition: { select: { name: true } } },
    }),
    db.registration.findMany({
      where: { status: { not: "DRAFT" } },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true, status: true, registrationType: true, createdAt: true,
        user: { select: { name: true, profile: { select: { educationLevel: { select: { name: true } } } } } },
        competition: { select: { name: true } },
      },
    }),
  ]);

  const tasks: { href: string; icon: IconName; title: string; meta: string; tone: "amber" | "red" | "blue" }[] = [];
  if (pendingReview) tasks.push({ href: "/admin/pendaftaran", icon: "clipboard", title: `Tinjau ${num(pendingReview)} pendaftaran`, meta: "Bukti persyaratan jalur Gratis menunggu keputusan", tone: "amber" });
  if (paymentsToVerify) tasks.push({ href: "/admin/pembayaran", icon: "qr", title: `Verifikasi ${num(paymentsToVerify)} pembayaran`, meta: "Bukti transfer QRIS sudah diunggah peserta", tone: "amber" });
  if (expiredCases) tasks.push({ href: "/admin/pembayaran", icon: "warning", title: `${num(expiredCases)} kasus pembayaran kedaluwarsa`, meta: "Peserta mengunggah bukti setelah batas waktu", tone: "red" });
  if (draftEvents) tasks.push({ href: "/admin/event", icon: "calendar", title: `${num(draftEvents)} event masih draf`, meta: "Belum terlihat peserta sampai diterbitkan", tone: "blue" });
  if (liveEvents.length === 0) tasks.push({ href: "/admin/event", icon: "eyeOff", title: "Tidak ada event yang bisa didaftar", meta: "Terbitkan event atau perpanjang tanggal pendaftaran", tone: "red" });

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Ringkasan langsung dari database: peserta, pendaftaran, pembayaran, dan event." showSearch={false} showBack={false}>
        <WibClock />
      </PageHeader>

      <section aria-label="Ringkasan" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat href="/admin/peserta" icon="user" tone="blue" label="Peserta terdaftar" value={num(participants)} hint={`+${num(participantsWeek)} dalam 7 hari`} />
        <AdminStat href="/admin/pendaftaran" icon="clipboard" tone="amber" label="Menunggu tinjauan" value={num(pendingReview)} hint={`${num(awaitingPayment)} menunggu bayar`} />
        <AdminStat href="/admin/pembayaran" icon="qr" tone="green" label="Pembayaran perlu dicek" value={num(paymentsToVerify)} hint={expiredCases ? `${num(expiredCases)} kasus kedaluwarsa` : "Tidak ada kasus kedaluwarsa"} />
        <AdminStat href="/admin/peserta" icon="check" tone="navy" label="Pendaftaran aktif" value={num(activeRegistrations)} hint="Siap mengikuti ujian" />
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Perlu tindakan</h2>
            <span className={cx("rounded-full px-2.5 py-1 text-xs font-semibold", tasks.length ? "bg-warning-soft text-warning" : "bg-success-soft text-success")}>
              {tasks.length ? `${tasks.length} tugas` : "Semua beres"}
            </span>
          </div>
          {tasks.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl bg-canvas p-4 text-sm text-ink-muted">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-success-soft text-success"><Icon name="check" size={18} /></span>
              Tidak ada pendaftaran atau pembayaran yang menunggu.
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {tasks.map((t) => (
                <li key={t.title}>
                  <Link href={t.href} className="group flex items-center gap-3.5 rounded-2xl bg-canvas p-3.5 transition hover:bg-line-soft">
                    <span className={cx("flex size-11 flex-none items-center justify-center rounded-2xl",
                      t.tone === "red" && "bg-danger-soft text-danger",
                      t.tone === "amber" && "bg-warning-soft text-warning",
                      t.tone === "blue" && "bg-brand-blue-soft text-brand-blue-deep")}>
                      <Icon name={t.icon} size={20} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold">{t.title}</span>
                      <span className="truncate text-xs text-ink-muted">{t.meta}</span>
                    </span>
                    <Icon name="chevronRight" size={18} className="text-ink-muted transition group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Event berjalan</h2>
            <Link href="/admin/event" className="text-sm font-medium text-brand-blue-deep hover:text-ink">Kelola</Link>
          </div>
          {liveEvents.length === 0 ? (
            <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada event yang membuka pendaftaran.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {liveEvents.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 rounded-2xl bg-canvas p-3.5">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold">{e.name}</span>
                    <span className="text-xs text-ink-muted">Tutup {e.registrationCloseAt ? fmtShort(e.registrationCloseAt) : "-"} WIB</span>
                  </span>
                  <span className="tabular rounded-full bg-surface px-3 py-1 text-xs font-semibold">{num(e._count.registrations)} pendaftar</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-3 rounded-2xl border border-line-soft p-3.5">
            <span className="flex size-10 flex-none items-center justify-center rounded-2xl bg-brand-navy text-brand-lime"><Icon name="clock" size={18} /></span>
            <span className="flex min-w-0 flex-col">
              <span className="text-xs text-ink-muted">Ujian terdekat</span>
              {nextExam ? (
                <span className="truncate text-sm font-semibold">
                  {fmtDay(nextExam.windowStartAt)} · {fmtTime(nextExam.windowStartAt)} WIB · {nextExam.subject.name} {nextExam.subject.educationLevel.name}
                </span>
              ) : (
                <span className="text-sm font-semibold">Belum ada jadwal</span>
              )}
            </span>
          </div>
        </Card>
      </div>

      <EventRegistrationChart />

      <Card className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Pendaftaran terbaru</h2>
          <Link href="/admin/pendaftaran" className="text-sm font-medium text-brand-blue-deep hover:text-ink">Lihat semua</Link>
        </div>
        {recent.length === 0 ? (
          <p className="rounded-2xl bg-canvas p-4 text-sm text-ink-muted">Belum ada pendaftaran.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <caption className="sr-only">Pendaftaran terbaru</caption>
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th scope="col" className="p-3 font-semibold">Nama</th>
                  <th scope="col" className="p-3 font-semibold">Event</th>
                  <th scope="col" className="p-3 font-semibold">Jenjang</th>
                  <th scope="col" className="p-3 font-semibold">Jalur</th>
                  <th scope="col" className="p-3 font-semibold">Status</th>
                  <th scope="col" className="p-3 text-right font-semibold">Waktu</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id} className="border-b border-line-soft last:border-0">
                    <th scope="row" className="p-3 font-semibold">{r.user.name}</th>
                    <td className="p-3 text-ink-muted">{r.competition.name}</td>
                    <td className="p-3">{r.user.profile?.educationLevel?.name ?? "-"}</td>
                    <td className={cx("p-3 font-semibold", r.registrationType === "VIP" ? "text-brand-blue-deep" : "text-ink-muted")}>{r.registrationType === "VIP" ? "VIP" : "Gratis"}</td>
                    <td className="p-3"><StatusPill status={r.status} /></td>
                    <td className="tabular p-3 text-right text-ink-muted">{fmtShort(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

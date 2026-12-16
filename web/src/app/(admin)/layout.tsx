import type { Metadata } from "next";
import { SessionUserProvider } from "@/components/layout/session-user";
import { AdminShell, type ShellEvent, type ShellTask } from "@/components/admin/admin-shell";
import { requireAdmin } from "@/server/auth/session";
import { db } from "@/server/db";
import { excludeDemoCompetitions } from "@/lib/demo-event";

// Halaman privat (butuh login): jangan diindeks mesin pencari.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Event yang ditampilkan di bar atas admin: yang sedang membuka pendaftaran, atau yang segera dibuka. */
async function shellEvent(): Promise<ShellEvent> {
  const now = new Date();
  const events = await db.competition.findMany({
    where: { ...excludeDemoCompetitions, status: "PUBLISHED", registrationCloseAt: { gt: now } },
    orderBy: { registrationOpenAt: "asc" },
    select: { name: true, registrationOpenAt: true },
  });
  const open = events.filter((e) => e.registrationOpenAt && e.registrationOpenAt <= now);
  const first = open[0] ?? events[0];
  if (!first) return { name: "", state: "none", extra: 0 };
  return { name: first.name, state: open.length ? "open" : "upcoming", extra: (open.length ? open.length : events.length) - 1 };
}

/** Antrean kerja admin untuk lonceng di bar atas (angka asli dari database). */
async function shellTasks(): Promise<ShellTask[]> {
  const [review, payments, expired] = await Promise.all([
    db.registration.count({ where: { status: "PENDING_REVIEW" } }),
    db.payment.count({ where: { status: "PENDING_VERIFICATION" } }),
    db.paymentExpiryCase.count({ where: { status: "AWAITING_REVIEW" } }),
  ]);
  return [
    { label: "Pendaftaran Gratis perlu ditinjau", count: review, href: "/admin/pendaftaran" },
    { label: "Pembayaran VIP menunggu verifikasi", count: payments, href: "/admin/pembayaran" },
    { label: "Laporan tagihan kedaluwarsa", count: expired, href: "/admin/pembayaran" },
  ];
}

// Shell khusus panel admin, terpisah dari area peserta.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const [activeEvent, tasks] = await Promise.all([shellEvent(), shellTasks()]);

  return (
    <SessionUserProvider user={user}>
      <AdminShell activeEvent={activeEvent} tasks={tasks}>{children}</AdminShell>
    </SessionUserProvider>
  );
}

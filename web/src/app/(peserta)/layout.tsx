import type { Metadata } from "next";
import { AppSidebar, AppTopBar, type ActiveRegistration } from "@/components/layout/sidebar";
import { SessionUserProvider } from "@/components/layout/session-user";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { db } from "@/server/db";
import { SiteFooter } from "@/components/layout/site-footer";

// Halaman privat (butuh login): jangan diindeks mesin pencari.
export const metadata: Metadata = { robots: { index: false, follow: false } };

async function getInitialActiveRegistration(userId: string): Promise<ActiveRegistration | null> {
  const rows = await db.registration.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    select: { registrationType: true, competition: { select: { name: true, eventEndAt: true } } },
    take: 10,
  });
  const now = new Date();
  const current = rows.find((r) => !r.competition.eventEndAt || r.competition.eventEndAt > now) ?? null;
  return current ? { registrationType: current.registrationType, competitionName: current.competition.name } : null;
}

// Shell area peserta. Ruang ujian (mode fokus tanpa sidebar) berada di luar grup ini.
export default async function PesertaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, actor] = await Promise.all([requireParticipant(), getCurrentActor()]);
  const initialRegistration = actor ? await getInitialActiveRegistration(actor.id) : null;

  return (
    <SessionUserProvider user={user}>
      {/* Lebar penuh: sidebar setinggi layar di kiri, bar atas + konten di kanan. */}
      <div className="flex min-h-screen w-full gap-4 p-2 sm:p-3 lg:gap-5">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <AppTopBar initialRegistration={initialRegistration} />
          <main className="flex min-w-0 flex-1 flex-col px-1 pb-4 sm:px-1">
            {children}
            <SiteFooter />
          </main>
        </div>
      </div>
    </SessionUserProvider>
  );
}

import type { Metadata } from "next";
import { AppSidebar, AppTopBar } from "@/components/layout/sidebar";
import { SessionUserProvider } from "@/components/layout/session-user";
import { requireParticipant } from "@/server/auth/session";
import { SiteFooter } from "@/components/layout/site-footer";

// Halaman privat (butuh login): jangan diindeks mesin pencari.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// Shell area peserta. Ruang ujian (mode fokus tanpa sidebar) berada di luar grup ini.
export default async function PesertaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireParticipant();

  return (
    <SessionUserProvider user={user}>
      {/* Lebar penuh: sidebar setinggi layar di kiri, bar atas + konten di kanan. */}
      <div className="flex min-h-screen w-full gap-4 p-2 sm:p-3 lg:gap-5">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <AppTopBar />
          <main className="flex min-w-0 flex-1 flex-col px-1 pb-4 sm:px-1">
            {children}
            <SiteFooter />
          </main>
        </div>
      </div>
    </SessionUserProvider>
  );
}

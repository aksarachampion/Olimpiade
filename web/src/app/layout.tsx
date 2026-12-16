import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ThemeInitScript } from "@/components/theme-init-script";
import { AdminWhatsAppButton } from "@/components/layout/admin-whatsapp-button";
import { HideOnAdmin } from "@/components/layout/hide-on-admin";
import { getSiteUrl } from "@/lib/site-url";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const siteDescription =
  "Olimpiade akademik nasional online untuk SD/MI, SMP/MTs, SMA/MA, dan Perguruan Tinggi. Jalur Gratis & VIP, ujian online, dan sertifikat terverifikasi.";

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  applicationName: "Aksara Champion",
  title: {
    default: "Aksara Champion",
    template: "%s · Aksara Champion",
  },
  description: siteDescription,
  // Judul & deskripsi OG/Twitter otomatis mengikuti metadata tiap halaman; gambarnya dari app/opengraph-image.tsx.
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Aksara Champion",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: class `dark` dipasang skrip di bawah sebelum React hidrasi.
    <html lang="id" className={`${jakarta.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <ThemeInitScript />
        {children}
        <HideOnAdmin><AdminWhatsAppButton /></HideOnAdmin>
      </body>
    </html>
  );
}

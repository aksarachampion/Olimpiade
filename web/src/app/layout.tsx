import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ThemeInitScript } from "@/components/theme-init-script";
import { AdminWhatsAppButton } from "@/components/layout/admin-whatsapp-button";
import { HideOnAdmin } from "@/components/layout/hide-on-admin";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: {
    default: "Aksara Champion",
    template: "%s · Aksara Champion",
  },
  description: "Platform olimpiade online Aksara Champion.",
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

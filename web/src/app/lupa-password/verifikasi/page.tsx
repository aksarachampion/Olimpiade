import type { Metadata } from "next";
import { PageTransition } from "@/components/motion/page-transition";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { VerificationFlow } from "./verification-flow";

export const metadata: Metadata = { title: "Pemulihan password" };

export default function VerifikasiPage() {
  return (
    <PageTransition selector="[data-anim]" className="relative flex min-h-screen flex-col overflow-hidden bg-brand-navy lg:flex-row">
      <section className="bg-hero-gradient relative flex min-h-[280px] flex-col justify-center gap-3 overflow-hidden px-6 py-8 text-white sm:px-10 lg:min-h-screen lg:w-[46%] lg:p-12">
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-brand-navy/35 via-brand-navy/20 to-brand-navy/55" />
        <ThemeLogo framed className="relative size-10" />
        <h1 className="relative max-w-md text-3xl font-semibold tracking-tight sm:text-4xl">Pemulihan akun Aksara Champion.</h1>
        <p className="relative max-w-sm text-sm text-white/85">Masukkan email akun untuk menerima kode verifikasi reset password melalui email.</p>
      </section>
      <section aria-hidden className="hidden flex-1 lg:block" />
      <div data-anim className="relative z-10 mx-auto -mt-10 w-[calc(100%-2rem)] max-w-[440px] lg:absolute lg:left-1/2 lg:top-1/2 lg:my-0 lg:-translate-x-1/2 lg:-translate-y-1/2"><VerificationFlow /></div>
    </PageTransition>
  );
}

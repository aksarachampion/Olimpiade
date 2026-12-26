import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeLogo } from "@/components/brand/theme-logo";

/** Kerangka halaman pemenang publik (tanpa login), senada dengan /verifikasi-sertifikat. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Aksara Champion, beranda">
          <ThemeLogo framed className="size-10" />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-semibold">Aksara</span>
            <span className="text-[13px] font-semibold text-ink-muted">Champion</span>
          </span>
        </Link>
        <Link href="/login" className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink-muted transition hover:bg-surface hover:text-ink">Masuk</Link>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-4 pb-16">{children}</main>
    </div>
  );
}

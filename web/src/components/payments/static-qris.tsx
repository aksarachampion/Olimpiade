"use client";

import { useState } from "react";
import { ThemeLogo } from "@/components/brand/theme-logo";

/** Berkas di folder public: QRIS statis panitia. */
export const STATIC_QRIS_SRC = "/qris.jpeg";

/** Logo Aksara Champion; mengikuti tema terang/gelap lewat komponen logo bersama. */
export function PaymentLogo() {
  return <ThemeLogo className="size-16" />;
}

/**
 * QRIS statis panitia dari folder public. Jika berkas tidak ditemukan, tampilkan
 * pesan konfigurasi dan jangan menampilkan QR kosong. Klik gambar untuk membukanya
 * ukuran penuh agar mudah dipindai.
 */
export function StaticQrisImage({ className = "" }: { className?: string }) {
  const [missing, setMissing] = useState(false);

  if (missing) {
    return (
      <p role="alert" className={`rounded-xl bg-danger-soft p-4 text-sm font-semibold text-danger ${className}`}>
        Gambar QRIS panitia belum tersedia. Hubungi administrator sebelum melakukan pembayaran.
      </p>
    );
  }

  return (
    <figure className={`flex flex-col items-center gap-2 ${className}`}>
      <a href={STATIC_QRIS_SRC} target="_blank" rel="noopener noreferrer" aria-label="Buka QRIS ukuran penuh" className="block rounded-2xl bg-white p-3 shadow-sm ring-1 ring-line">
        {/* eslint-disable-next-line @next/next/no-img-element -- berkas statis dari folder public. */}
        <img
          src={STATIC_QRIS_SRC}
          alt="QRIS statis panitia Aksara Champion"
          onError={() => setMissing(true)}
          className="mx-auto block h-auto w-full max-w-[340px] object-contain sm:max-w-[460px]"
        />
      </a>
      <figcaption className="text-xs text-ink-muted">Ketuk QRIS untuk membukanya ukuran penuh.</figcaption>
    </figure>
  );
}

"use client";

import { useState } from "react";
import { ThemeLogo } from "@/components/brand/theme-logo";

/**
 * QRIS statis panitia lewat route ber-sesi: memakai unggahan Super Admin atau berkas
 * public/qris.jpeg, dan 404 bila QRIS sudah dihapus admin.
 */
export const STATIC_QRIS_SRC = "/api/payments/qris";

/** Logo Aksara Champion; mengikuti tema terang/gelap lewat komponen logo bersama. */
export function PaymentLogo() {
  return <ThemeLogo className="size-16" />;
}

/** Pesan pengganti bila QRIS tidak tersedia (dihapus admin / belum diunggah). */
export function QrisUnavailable({ className = "" }: { className?: string }) {
  return (
    <p role="alert" className={`rounded-xl bg-danger-soft p-4 text-sm font-semibold text-danger ${className}`}>
      QRIS belum tersedia, hubungi panitia. Jangan melakukan pembayaran sebelum QRIS resmi ditampilkan di sini.
    </p>
  );
}

/**
 * QRIS statis panitia. Jika gambar gagal dimuat (QRIS dihapus/belum ada), tampilkan pesan
 * "QRIS belum tersedia" dan jangan menampilkan gambar rusak. Klik gambar untuk membukanya
 * ukuran penuh agar mudah dipindai.
 */
export function StaticQrisImage({
  className = "",
  src = STATIC_QRIS_SRC,
  imgClassName = "mx-auto block h-auto w-full max-w-[340px] object-contain sm:max-w-[460px]",
  alt = "QRIS statis panitia Aksara Champion",
  caption = true,
}: {
  className?: string;
  src?: string;
  imgClassName?: string;
  alt?: string;
  caption?: boolean;
}) {
  const [missing, setMissing] = useState(false);

  if (missing) return <QrisUnavailable className={className} />;

  return (
    <figure className={`flex flex-col items-center gap-2 ${className}`}>
      <a href={src} target="_blank" rel="noopener noreferrer" aria-label="Buka QRIS ukuran penuh" className="block rounded-2xl bg-white p-3 shadow-sm ring-1 ring-line">
        {/* eslint-disable-next-line @next/next/no-img-element -- gambar privat dari route ber-sesi. */}
        <img src={src} alt={alt} onError={() => setMissing(true)} className={imgClassName} />
      </a>
      {caption && <figcaption className="text-xs text-ink-muted">Ketuk QRIS untuk membukanya ukuran penuh.</figcaption>}
    </figure>
  );
}

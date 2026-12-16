"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Sembunyikan elemen global (mis. tombol WhatsApp) di panel admin agar tidak menutupi tabel,
 * dan di ruang ujian: tombol melayang menutupi opsi jawaban dan membuka tab baru (tercatat keluar halaman).
 */
export function HideOnAdmin({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/ujian/")) return null;
  return <>{children}</>;
}

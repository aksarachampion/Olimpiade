"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Sembunyikan elemen global (mis. tombol WhatsApp) di panel admin agar tidak menutupi tabel. */
export function HideOnAdmin({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
  return <>{children}</>;
}

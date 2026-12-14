import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";

/**
 * UI-ADM-21 — kerangka halaman Pengaturan Sistem. Isinya hanya panel yang
 * benar-benar tersimpan di database (pengaturan aktif, QRIS, Twibbon).
 */
export function PengaturanClient({ children }: { children?: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Pengaturan Sistem"
        subtitle="Konfigurasi global platform. Setiap perubahan tersimpan di database dan tercatat di audit log."
        showBack={false}
      />
      {children}
    </>
  );
}

"use client";

import { useRef, type ReactNode } from "react";

/**
 * Form filter leaderboard (GET). Pilihan dropdown langsung diterapkan; kolom teks
 * diterapkan lewat tombol Cari atau Enter. Saat event/jenjang berubah, mapel lama
 * dikosongkan supaya server memilih mapel yang sesuai.
 */
export function AutoSubmitForm({ className, children, action = "/leaderboard" }: { className?: string; children: ReactNode; action?: string }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      method="get"
      action={action}
      className={className}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        if (!(target instanceof HTMLSelectElement)) return;
        const form = ref.current;
        if (!form) return;
        if (target.name === "event" || target.name === "jenjang") {
          const mapel = form.elements.namedItem("mapel");
          if (mapel instanceof HTMLSelectElement) mapel.value = "";
        }
        form.requestSubmit();
      }}
    >
      {children}
    </form>
  );
}

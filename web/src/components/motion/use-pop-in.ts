"use client";

import { useEffect, type RefObject } from "react";

/** Animasi muncul ringan berbasis CSS untuk panel/dropdown saat `open` menjadi true. */
export function usePopIn(ref: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    el.classList.remove("ac-pop-in");
    // Paksa reflow ringan hanya saat dropdown dibuka agar animasi diputar ulang.
    void el.offsetWidth;
    el.classList.add("ac-pop-in");
  }, [ref, open]);
}

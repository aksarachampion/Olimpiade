"use client";

import { useEffect, useState } from "react";
import GlowCursor from "@/components/reactbits/GlowCursor";

/**
 * Jejak cahaya kursor (React Bits GlowCursor) sebagai lapisan tetap di atas landing page.
 * Ringan: kualitas rendah, resolusi 1x, dan simulasi berhenti sendiri saat kursor diam.
 * Hanya aktif di pointer presisi (mouse/trackpad) dan tanpa preferensi "kurangi gerakan".
 * Kursor sistem tetap terlihat; lapisan ini tidak menangkap klik.
 */
export function GlowCursorLayer() {
  const [enabled, setEnabled] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setEnabled(fine.matches && !reduce.matches);
    update();
    fine.addEventListener("change", update);
    reduce.addEventListener("change", update);

    const html = document.documentElement;
    const syncTheme = () => setDark(html.classList.contains("dark"));
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(html, { attributes: true, attributeFilter: ["class"] });

    return () => {
      fine.removeEventListener("change", update);
      reduce.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  if (!enabled) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[90]">
      <GlowCursor
        key={dark ? "dark" : "light"}
        theme={dark ? "dark" : "light"}
        color={dark ? "#62e4d4" : "#3a4efb"}
        secondaryColor={dark ? "#3a4efb" : "#62e4d4"}
        intensity={dark ? 1.1 : 0.9}
        trailWidth={2.5}
        linger={1}
        glow={dark ? 1 : 0.6}
        quality="low"
        maxDevicePixelRatio={1}
      />
    </div>
  );
}

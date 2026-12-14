"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/components/ui/primitives";

export type SubjectTab = { id: string; label: string; content: ReactNode };

/**
 * Tab mata pelajaran. Konten tiap tab (hasil terpublikasi atau keadaan
 * "belum diumumkan") dirender di server dan dikirim lewat props.
 */
export function SubjectTabs({ tabs }: { tabs: SubjectTab[] }) {
  const [activeId, setActiveId] = useState(tabs[0]?.id);
  const baseId = useId();
  const activeIndex = Math.max(0, tabs.findIndex((t) => t.id === activeId));
  const active = tabs[activeIndex];

  // Navigasi panah kiri/kanan antar tab (pola ARIA tabs).
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" ? 1 : -1;
    const next = (index + dir + tabs.length) % tabs.length;
    setActiveId(tabs[next]!.id);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  }

  if (!active) return null;

  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div
          role="tablist"
          aria-label="Mata pelajaran"
          className="inline-flex gap-1.5 rounded-[14px] border border-line bg-surface p-1"
        >
          {tabs.map((t, i) => {
            const selected = i === activeIndex;
            return (
              <button
                key={t.id}
                id={`${baseId}-tab-${i}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveId(t.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className={cx(
                  "min-h-11 rounded-[10px] px-3.5 text-[13px] font-bold whitespace-nowrap transition-colors",
                  selected
                    ? "bg-brand-navy text-white dark:bg-brand-blue"
                    : "text-ink-muted hover:bg-canvas hover:text-ink",
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeIndex}`}
        className="flex flex-col gap-5"
      >
        {active.content}
      </div>
    </>
  );
}

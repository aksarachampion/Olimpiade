import type { ReactNode } from "react";
import { cx } from "@/components/ui/primitives";

/**
 * Transisi masuk halaman berbasis CSS ringan (tanpa GSAP runtime dan tanpa
 * menyembunyikan konten dengan opacity: 0), sehingga perpindahan halaman terasa instan.
 */
export function PageTransition({
  children,
  className = "flex flex-col gap-6",
}: {
  children: ReactNode;
  className?: string;
  selector?: string;
}) {
  return <div className={cx("ac-page-enter", className)}>{children}</div>;
}

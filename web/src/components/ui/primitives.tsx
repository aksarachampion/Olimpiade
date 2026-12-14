import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// Gabung class secara sederhana (tanpa dependensi tambahan).
export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/* ---------- Card ---------- */

export function Card({
  className,
  children,
  as: Tag = "div",
  ...rest
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "article";
} & Omit<ComponentProps<"div">, "className" | "children">) {
  return (
    <Tag
      className={cx(
        "rounded-[28px] bg-surface p-5 shadow-[0_1px_2px_rgba(37,41,67,0.04),0_8px_24px_rgba(37,41,67,0.04)] sm:p-6",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({
  title,
  action,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex items-center justify-between gap-3", className)}>
      <h2 className="text-lg font-bold">{title}</h2>
      {action}
    </div>
  );
}

/* ---------- Badge ---------- */

const badgeTones = {
  blue: "bg-brand-blue-soft text-brand-blue-deep",
  lime: "bg-brand-lime text-brand-navy",
  limeSoft: "bg-brand-lime-soft text-brand-navy",
  navy: "bg-brand-navy text-white",
  green: "bg-success-soft text-success",
  amber: "bg-warning-soft text-warning",
  red: "bg-danger-soft text-danger",
  gray: "bg-canvas text-ink-muted",
} as const;

export type BadgeTone = keyof typeof badgeTones;

export function Badge({
  tone = "blue",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex flex-none items-center gap-1 rounded-full px-2.5 py-1.5 text-xs leading-none font-bold whitespace-nowrap",
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------- Button ---------- */

const buttonVariants = {
  lime: "bg-brand-lime text-brand-navy hover:brightness-95",
  navy: "bg-brand-navy text-white hover:bg-[#1b1e33] dark:bg-brand-blue dark:hover:bg-brand-blue-deep",
  blue: "bg-brand-blue text-white hover:bg-brand-blue-deep",
  outline: "border border-line bg-surface text-ink hover:bg-canvas",
  outlineLight: "border-[1.5px] border-white/70 text-white hover:bg-white/10",
  ghost: "text-ink-muted hover:bg-canvas hover:text-ink",
} as const;

const buttonSizes = {
  md: "min-h-11 px-[18px] text-sm",
  sm: "min-h-9 px-3.5 text-xs",
} as const;

export type ButtonVariant = keyof typeof buttonVariants;

function buttonClass(
  variant: ButtonVariant,
  size: keyof typeof buttonSizes,
  className?: string,
) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-xl font-bold transition disabled:cursor-not-allowed disabled:opacity-50",
    buttonVariants[variant],
    buttonSizes[size],
    className,
  );
}

export function Button({
  variant = "navy",
  size = "md",
  className,
  type = "button",
  ...rest
}: ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: keyof typeof buttonSizes;
}) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      {...rest}
    />
  );
}

export function ButtonLink({
  variant = "navy",
  size = "md",
  className,
  ...rest
}: ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: keyof typeof buttonSizes;
}) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}

/* ---------- Lain-lain ---------- */

export function ProgressBar({
  value,
  max = 100,
  label,
  className,
  barClassName = "bg-brand-blue",
}: {
  value: number;
  max?: number;
  label: string;
  className?: string;
  barClassName?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cx("h-2 rounded-full bg-brand-mist", className)}
    >
      <div
        className={cx("h-2 rounded-full", barClassName)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function IconTile({
  children,
  tone = "blue",
  className,
}: {
  children: ReactNode;
  tone?: "blue" | "lime" | "navy" | "gray";
  className?: string;
}) {
  const tones = {
    blue: "bg-brand-blue-soft text-brand-blue",
    lime: "bg-brand-lime-soft text-brand-navy",
    navy: "bg-brand-navy text-brand-lime",
    gray: "bg-canvas text-ink-muted",
  };
  return (
    <span
      className={cx(
        "flex size-11 flex-none items-center justify-center rounded-xl",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Note({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warning";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "rounded-2xl border p-4 text-sm leading-relaxed",
        tone === "info"
          ? "border-line bg-canvas text-ink-muted"
          : "border-warning-line bg-warning-soft text-warning-ink",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Teks khusus pembaca layar. */
export function SrOnly({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}

"use client";

import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { LEGAL_PATHS } from "@/lib/legal";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { z } from "zod";
import { Icon } from "@/components/ui/icon";
import { Badge, Button, Card, IconTile, cx } from "@/components/ui/primitives";
import { changePassword, logoutAllDevices } from "@/server/auth/account-actions";

/* ---------- Kebijakan password (SEC-AUTH-02, FSD M-02) ---------- */

// Sama dengan validasi server (account-actions.ts) dan pendaftaran akun.
const MIN = 10;
const MAX = 128;
// Contoh kecil daftar password umum; produksi memakai daftar ≥100.000 entri.
const COMMON = new Set([
  "password",
  "password1",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "11111111",
  "00000000",
  "qwerty123",
  "qwertyuiop",
  "iloveyou",
  "admin123",
  "aksara123",
  "olimpiade",
  "bismillah",
  "indonesia",
]);

type Ctx = { email: string; name: string };

function policyChecks(pw: string, ctx: Ctx) {
  const lower = pw.toLowerCase();
  const local = ctx.email.split("@")[0]?.toLowerCase() ?? "";
  return [
    { ok: pw.length >= MIN, label: `Minimal ${MIN} karakter` },
    { ok: pw.length > 0 && pw.length <= MAX, label: `Maksimal ${MAX} karakter` },
    // Sama dengan passwordSchema pendaftaran (registration-validation.ts).
    { ok: /[A-Z]/.test(pw) && /[a-z]/.test(pw), label: "Ada huruf besar dan huruf kecil" },
    { ok: /[0-9]/.test(pw), label: "Ada angka" },
    {
      ok: pw.length > 0 && !COMMON.has(lower),
      label: "Bukan password umum yang mudah ditebak",
    },
    {
      ok:
        pw.length > 0 &&
        lower !== ctx.email.toLowerCase() &&
        lower !== local &&
        lower.replace(/\s+/g, "") !== ctx.name.toLowerCase().replace(/\s+/g, ""),
      label: "Tidak sama dengan email atau nama",
    },
  ];
}

function makeSchema(ctx: Ctx) {
  return z
    .object({
      current: z.string().min(1, "Masukkan password lama."),
      next: z
        .string()
        .min(MIN, `Password minimal ${MIN} karakter.`)
        .max(MAX, `Password maksimal ${MAX} karakter.`)
        .refine((v) => !COMMON.has(v.toLowerCase()), {
          message: "Password ini terlalu umum. Pilih yang lebih sulit ditebak.",
        })
        .regex(/[A-Z]/, "Password harus mengandung huruf besar.")
        .regex(/[a-z]/, "Password harus mengandung huruf kecil.")
        .regex(/[0-9]/, "Password harus mengandung angka.")
        .refine((v) => policyChecks(v, ctx).at(-1)!.ok, {
          message: "Password tidak boleh sama dengan email atau nama.",
        }),
      confirm: z.string().min(1, "Ulangi password baru."),
    })
    .superRefine((v, c) => {
      if (v.confirm && v.next !== v.confirm)
        c.addIssue({ code: "custom", path: ["confirm"], message: "Konfirmasi tidak sama dengan password baru." });
      if (v.current && v.next && v.current === v.next)
        c.addIssue({ code: "custom", path: ["next"], message: "Password baru harus berbeda dari password lama." });
    });
}

/** Skor 0–4: panjang + variasi karakter; password umum selalu 0. */
function strength(pw: string) {
  if (!pw) return 0;
  if (pw.length < MIN || COMMON.has(pw.toLowerCase())) return 1;
  let s = 1;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds >= 3) s++;
  return Math.min(4, s);
}

const strengthMeta = [
  { label: "Belum diisi", bar: "bg-brand-mist", text: "text-ink-muted" },
  { label: "Lemah", bar: "bg-danger", text: "text-danger" },
  { label: "Cukup", bar: "bg-warning", text: "text-warning" },
  { label: "Kuat", bar: "bg-brand-blue", text: "text-brand-blue-deep" },
  { label: "Sangat kuat", bar: "bg-success", text: "text-success" },
];

/* ---------- Halaman ---------- */

/** Persetujuan data dari profil peserta (null = belum tercatat). */
export type Consent = {
  privacyAcceptedAt: string | null;
  policyVersion: string | null;
  guardianConsentAt: string | null;
  guardianRequired: boolean;
  levelName: string | null;
};

export function AccountSettings({
  email,
  name,
  consent,
}: {
  email: string;
  name: string;
  consent: Consent;
}) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
      <PasswordCard ctx={{ email, name }} />
      <div className="flex flex-col gap-5">
        <SessionsCard />
        <ConsentCard consent={consent} />
      </div>
    </div>
  );
}

/* ---------- Ganti password ---------- */

type PwField = "current" | "next" | "confirm";
type PwState = "idle" | "saving" | "saved" | "error";

/** Dipakai juga oleh halaman Akun Saya panel admin (/admin/akun). */
export function PasswordCard({ ctx }: { ctx: Ctx }) {
  const reduce = useReducedMotion();
  const [values, setValues] = useState<Record<PwField, string>>({
    current: "",
    next: "",
    confirm: "",
  });
  const [errors, setErrors] = useState<Partial<Record<PwField, string>>>({});
  const [status, setStatus] = useState<PwState>("idle");
  const [serverError, setServerError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const checks = policyChecks(values.next, ctx);
  const score = strength(values.next);
  const meta = strengthMeta[score]!;

  const set = (k: PwField, v: string) => {
    setValues((s) => ({ ...s, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
    if (status === "saved" || status === "error") setStatus("idle");
    setServerError(null);
  };

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const r = makeSchema(ctx).safeParse(values);
    if (!r.success) {
      const next: Partial<Record<PwField, string>> = {};
      for (const issue of r.error.issues) {
        const k = issue.path[0] as PwField;
        next[k] ??= issue.message;
      }
      setErrors(next);
      setStatus("error");
      const first = (["current", "next", "confirm"] as const).find((k) => next[k]);
      if (first) document.getElementById(`pw-${first}`)?.focus();
      return;
    }
    setErrors({});
    setServerError(null);
    setStatus("saving");
    startTransition(async () => {
      try {
        const res = await changePassword(values);
        if (res.ok) {
          setValues({ current: "", next: "", confirm: "" });
          setStatus("saved");
          return;
        }
        if (res.fieldErrors) {
          setErrors(res.fieldErrors);
          const first = (["current", "next", "confirm"] as const).find((k) => res.fieldErrors?.[k]);
          if (first) document.getElementById(`pw-${first}`)?.focus();
        }
        setServerError(res.error ?? null);
        setStatus("error");
      } catch {
        setServerError("Gagal menyimpan password. Periksa koneksi lalu coba lagi.");
        setStatus("error");
      }
    });
  };

  return (
    <Card as="section" className="flex flex-col gap-6" aria-labelledby="pw-title">
      <div className="flex items-start gap-4">
        <IconTile tone="blue">
          <Icon name="lock" />
        </IconTile>
        <div className="flex flex-col gap-1">
          <h2 id="pw-title" className="text-lg font-semibold tracking-tight">
            Ganti password
          </h2>
          <p className="text-sm text-ink-muted">
            Gunakan password yang panjang dan unik. Tidak perlu simbol khusus — panjang lebih penting.
          </p>
        </div>
      </div>

      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        <PasswordInput
          id="pw-current"
          label="Password lama"
          autoComplete="current-password"
          value={values.current}
          onChange={(v) => set("current", v)}
          error={errors.current}
        />

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <PasswordInput
              id="pw-next"
              label="Password baru"
              autoComplete="new-password"
              value={values.next}
              onChange={(v) => set("next", v)}
              error={errors.next}
              describedBy="pw-strength"
            />
            <div id="pw-strength" className="flex flex-col gap-2">
              <div className="flex gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((i) => (
                  <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-mist">
                    <motion.span
                      className={cx("block h-full rounded-full", meta.bar)}
                      initial={false}
                      animate={{ width: score >= i ? "100%" : "0%" }}
                      transition={reduce ? { duration: 0 } : { duration: 0.25 }}
                    />
                  </span>
                ))}
              </div>
              <p className="text-[13px] text-ink-muted">
                Kekuatan: <span className={cx("font-semibold", meta.text)}>{meta.label}</span>
              </p>
            </div>
          </div>

          <PasswordInput
            id="pw-confirm"
            label="Konfirmasi password baru"
            autoComplete="new-password"
            value={values.confirm}
            onChange={(v) => set("confirm", v)}
            error={errors.confirm}
            success={
              values.confirm.length > 0 && values.confirm === values.next
                ? "Password cocok."
                : undefined
            }
          />
        </div>

        <ul className="grid gap-2 rounded-2xl bg-canvas p-4 sm:grid-cols-2" aria-label="Syarat password">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center gap-2.5 text-[13px]">
              <span
                className={cx(
                  "flex size-5 flex-none items-center justify-center rounded-full transition",
                  c.ok ? "bg-success text-white" : "bg-surface text-ink-muted",
                )}
              >
                <Icon name={c.ok ? "check" : "close"} size={12} strokeWidth={2.6} />
              </span>
              <span className={c.ok ? "text-ink" : "text-ink-muted"}>{c.label}</span>
              <span className="sr-only">{c.ok ? "terpenuhi" : "belum terpenuhi"}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-col-reverse gap-3 border-t border-line-soft pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div role="status" aria-live="polite" className="min-h-6 text-sm">
            <AnimatePresence mode="wait" initial={false}>
              {status === "saved" && (
                <motion.p
                  key="saved"
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0 }}
                  className="flex items-center gap-2 font-semibold text-success"
                >
                  <Icon name="check" size={18} />
                  Password berhasil diperbarui. Perangkat lain telah dikeluarkan.
                </motion.p>
              )}
              {status === "error" && (
                <motion.p
                  key="error"
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0 }}
                  className="flex items-center gap-2 font-semibold text-danger"
                >
                  <Icon name="warning" size={18} />
                  {serverError ?? "Periksa kembali isian password."}
                </motion.p>
              )}
              {status === "saving" && (
                <motion.p key="saving" className="text-ink-muted">
                  Menyimpan password…
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <Button
            type="submit"
            variant="navy"
            disabled={status === "saving"}
            aria-busy={status === "saving"}
            className="min-w-40 rounded-full"
          >
            {status === "saving" ? (
              <>
                <Spinner />
                Menyimpan…
              </>
            ) : (
              "Simpan password"
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  error,
  success,
  autoComplete,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  success?: string;
  autoComplete: string;
  describedBy?: string;
}) {
  const [show, setShow] = useState(false);
  const msgId = `${id}-msg`;
  const describe =
    [error || success ? msgId : null, describedBy].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink-muted">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={describe}
          maxLength={MAX + 1}
          className={cx(
            "h-12 w-full rounded-2xl bg-canvas pr-14 pl-4 text-sm text-ink outline-none transition focus:bg-surface focus:ring-2 focus:ring-brand-blue",
            error && "bg-danger-soft/60 ring-2 ring-danger focus:ring-danger",
          )}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? `Sembunyikan ${label.toLowerCase()}` : `Tampilkan ${label.toLowerCase()}`}
          aria-pressed={show}
          aria-controls={id}
          className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition hover:bg-line-soft hover:text-ink"
        >
          <Icon name={show ? "eyeOff" : "eye"} size={18} />
        </button>
      </div>
      {error ? (
        <p id={msgId} className="flex items-start gap-1.5 text-[13px] text-danger">
          <Icon name="warning" size={15} className="mt-0.5 flex-none" />
          {error}
        </p>
      ) : success ? (
        <p id={msgId} className="flex items-center gap-1.5 text-[13px] text-success">
          <Icon name="check" size={15} className="flex-none" />
          {success}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- Keluar dari semua perangkat ---------- */

export function SessionsCard() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  return (
    <Card as="section" className="flex flex-col gap-4" aria-labelledby="sesi-title">
      <div className="flex items-start gap-4">
        <IconTile tone="gray">
          <Icon name="shield" />
        </IconTile>
        <div className="flex flex-col gap-1">
          <h2 id="sesi-title" className="text-base font-semibold tracking-tight">
            Sesi login
          </h2>
          <p className="text-sm text-ink-muted">
            Curiga akunmu dipakai orang lain? Keluarkan akun dari semua perangkat sekaligus.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-2xl bg-canvas p-3.5">
        <span className="size-2 flex-none rounded-full bg-success" aria-hidden="true" />
        <span className="flex-1 text-sm">Perangkat ini</span>
        <Badge tone="green">Aktif</Badge>
      </div>
      <Button
        variant="outline"
        onClick={() => dialogRef.current?.showModal()}
        className="rounded-full text-danger hover:bg-danger-soft"
      >
        <Icon name="logout" size={18} />
        Keluar dari semua perangkat
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(e) => {
          // Klik di luar panel (backdrop) menutup dialog.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[28px] bg-surface p-0 text-ink shadow-[0_24px_60px_rgba(37,41,67,0.24)] backdrop:bg-brand-navy/40 backdrop:backdrop-blur-sm"
      >
        <div className="flex flex-col gap-5 p-6">
          <span className="flex size-12 items-center justify-center rounded-full bg-danger-soft text-danger">
            <Icon name="logout" size={22} />
          </span>
          <div className="flex flex-col gap-2">
            <h2 id={titleId} className="text-xl font-semibold tracking-tight">
              Keluar dari semua perangkat?
            </h2>
            <p id={descId} className="text-sm leading-relaxed text-ink-muted">
              Semua sesi login, termasuk perangkat ini, akan diakhiri. Kamu perlu masuk lagi
              dengan email dan password.
            </p>
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => dialogRef.current?.close()}
              className="rounded-full"
              autoFocus
            >
              Batal
            </Button>
            <form action={logoutAllDevices}>
              <ConfirmLogoutButton />
            </form>
          </div>
        </div>
      </dialog>
    </Card>
  );
}

function ConfirmLogoutButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-danger px-[18px] text-sm font-bold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto"
    >
      {pending ? (
        <>
          <Spinner />
          Mengeluarkan…
        </>
      ) : (
        "Ya, keluar semua"
      )}
    </button>
  );
}

/* ---------- Persetujuan data ---------- */

function ConsentCard({ consent }: { consent: Consent }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <Card as="section" className="flex flex-col gap-4" aria-labelledby="consent-title">
      <div className="flex items-start gap-4">
        <IconTile tone="lime">
          <Icon name="clipboard" />
        </IconTile>
        <div className="flex flex-col gap-1">
          <h2 id="consent-title" className="text-base font-semibold tracking-tight">
            Persetujuan data
          </h2>
          <p className="text-sm text-ink-muted">
            Persetujuan yang kamu berikan saat mendaftar akun.
          </p>
        </div>
      </div>

      <dl className="flex flex-col divide-y divide-line-soft rounded-2xl bg-canvas px-4">
        <ConsentRow label="Kebijakan privasi">
          {consent.privacyAcceptedAt ? (
            <Badge tone="green">
              <Icon name="check" size={12} strokeWidth={2.6} />
              Disetujui
            </Badge>
          ) : (
            <Badge tone="gray">Belum tercatat</Badge>
          )}
        </ConsentRow>
        <ConsentRow label="Tanggal persetujuan">
          <span className="text-right text-[13px] font-semibold">{consent.privacyAcceptedAt ?? "-"}</span>
        </ConsentRow>
        <ConsentRow label="Versi">
          <span className="text-right text-[13px] font-semibold">{consent.policyVersion ?? "-"}</span>
        </ConsentRow>
        <ConsentRow label="Persetujuan wali">
          <span className="text-right text-[13px] font-semibold">
            {consent.guardianConsentAt
              ? `Diberikan · ${consent.guardianConsentAt}`
              : consent.guardianRequired
                ? "Belum diberikan"
                : `Tidak diperlukan${consent.levelName ? ` (${consent.levelName})` : ""}`}
          </span>
        </ConsentRow>
      </dl>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center justify-between gap-2 rounded-2xl px-1 text-sm font-semibold text-brand-blue-deep transition hover:text-brand-blue"
      >
        {open ? "Sembunyikan ringkasan" : "Baca ringkasan penggunaan data"}
        <Icon
          name="chevronRight"
          size={18}
          className={cx("transition-transform", open ? "-rotate-90" : "rotate-90")}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <ul className="flex flex-col gap-2.5 pb-1 text-[13px] leading-relaxed text-ink-muted">
              {[
                "Nama, sekolah, dan nilai dipakai untuk peringkat dan sertifikat.",
                "Email dan WhatsApp dipakai untuk informasi ujian dan pembayaran.",
                "Alamat dipakai untuk pengiriman hadiah atau merchandise.",
                "Data tidak dijual atau dibagikan ke pihak lain di luar kebutuhan kompetisi.",
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <span className="mt-2 size-1.5 flex-none rounded-full bg-brand-blue" />
                  {t}
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      <p className="border-t border-line-soft pt-4 text-[13px] leading-relaxed text-ink-muted">
        Ingin salinan atau penghapusan data? Hubungi panitia melalui menu bantuan WhatsApp. Baca selengkapnya di{" "}
        <Link href={LEGAL_PATHS.privacy} className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">
          Kebijakan Privasi
        </Link>
        .
      </p>
    </Card>
  );
}

function ConsentRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 py-2.5">
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}

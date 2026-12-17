"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { login, type LoginState } from "@/server/auth/actions";
import { Icon } from "@/components/ui/icon";
import { getAdminWhatsAppHref } from "@/lib/admin-whatsapp";
import { readJson } from "@/lib/read-json";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const forgotRef = useRef<HTMLDialogElement>(null);

  return (
    <>
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-[34px] font-bold tracking-[-0.03em] text-[#14183a] dark:text-white">Masuk ke akunmu</h2>
        <p className="text-[15px] text-[#5b6075] dark:text-[#A8B2CC]">
          Gunakan email dan password yang terdaftar.
        </p>
      </div>

      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-danger-line bg-danger-soft p-3.5 text-sm font-semibold text-danger"
        >
          <Icon name="warning" size={18} className="mt-px flex-none" />
          {state.error}
        </div>
      )}

      <Field
        id="email"
        label="Email"
        error={state.fieldErrors?.email}
        icon="mail"
      >
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={state.email}
          placeholder="nama@email.com"
          aria-invalid={!!state.fieldErrors?.email}
          aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
        className="h-full w-full bg-transparent text-[15px] text-[#14183a] outline-none placeholder:text-[#9aa0b4] dark:text-[#F8FAFC] dark:placeholder:text-[#A8B2CC]/70"
        />
      </Field>

      <Field
        id="password"
        label="Password"
        error={state.fieldErrors?.password}
        icon="lock"
        trailing={
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            className="-mr-2 flex size-10 items-center justify-center rounded-lg text-ink-muted hover:text-ink"
          >
            <Icon name={showPassword ? "eyeOff" : "eye"} size={18} />
          </button>
        }
      >
        <input
          id="password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Masukkan password"
          aria-invalid={!!state.fieldErrors?.password}
          aria-describedby={state.fieldErrors?.password ? "password-error" : undefined}
          className="h-full w-full bg-transparent text-[15px] text-[#14183a] outline-none placeholder:text-[#9aa0b4] dark:text-[#F8FAFC] dark:placeholder:text-[#A8B2CC]/70"
        />
      </Field>

      <div className="flex items-center justify-between gap-3 text-[14px]">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
          <input type="checkbox" name="remember" className="size-4 accent-brand-blue" />
          Ingat saya
        </label>
        <button
          type="button"
          onClick={() => forgotRef.current?.showModal()}
          className="min-h-11 rounded-lg px-1 font-bold text-[#2f4bf0] hover:underline dark:text-[#D8FF35] dark:hover:text-[#50DDBB]"
        >
          Lupa password?
        </button>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-2xl bg-[#2f4bf0] text-[17px] font-bold text-white shadow-[0_14px_30px_-12px_rgba(47,75,240,0.6)] transition hover:bg-[#2640e0] dark:bg-[linear-gradient(90deg,#2f4bf0,#33a4fa)] dark:shadow-[0_14px_30px_-12px_rgba(51,164,250,0.55)] dark:hover:bg-[linear-gradient(90deg,#2640e0,#2a95f0)] disabled:opacity-60"
      >
        {pending ? "Memeriksa…" : "Masuk"}
        {!pending && <Icon name="arrowRight" size={18} />}
      </button>

      <p className="text-center text-[15px] text-[#5b6075] dark:text-[#A8B2CC]">
        Belum punya akun?{" "}<Link href="/register" className="font-bold text-[#2f4bf0] hover:underline dark:text-[#D8FF35] dark:hover:text-[#50DDBB]">Daftar sekarang</Link>
      </p>
    </form>
    {/* Dialog di luar form login: form tidak boleh bersarang. */}
    <ForgotPasswordDialog dialogRef={forgotRef} />
    </>
  );
}

type ForgotStep = "email" | "code" | "done";
type ApiError = { error?: { message?: string; fields?: Record<string, string> } };

const inputClass =
  "h-12 rounded-xl border border-line bg-surface px-3.5 text-[15px] font-normal outline-none focus:border-brand-blue";

function ForgotPasswordDialog({
  dialogRef,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) {
  const [step, setStep] = useState<ForgotStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [resendIn, setResendIn] = useState(0);
  const [ttlMinutes, setTtlMinutes] = useState(15);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendIn]);

  const post = async (url: string, body: unknown) => {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await readJson<ApiError & { resendSeconds?: number; ttlMinutes?: number }>(response);
    if (!response.ok) {
      setFieldErrors(data.error?.fields ?? {});
      throw new Error(data.error?.message ?? "Permintaan gagal. Coba lagi.");
    }
    setFieldErrors({});
    return data;
  };

  const requestCode = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await post("/api/auth/forgot-password", { email });
      setStep("code");
      setResendIn(data.resendSeconds ?? 60);
        setTtlMinutes(Number(data.ttlMinutes) || 15);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Permintaan gagal.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/reset-password", { email, code, password, confirmPassword });
      setStep("done");
      const loginEmail = document.getElementById("email") as HTMLInputElement | null;
      if (loginEmail) loginEmail.value = email.trim().toLowerCase();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Permintaan gagal.");
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    dialogRef.current?.close();
    if (step === "done") {
      setStep("email");
      setCode("");
      setPassword("");
      setConfirmPassword("");
      document.getElementById("password")?.focus();
    }
  };

  const whatsappHref = getAdminWhatsAppHref(
    `Halo Panitia Aksara Champion, saya lupa password dan tidak menerima kode reset di email.\nEmail akun: ${email.trim() || "-"}\nMohon bantuan. Terima kasih.`,
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lupa-judul"
      className="m-auto w-[min(420px,calc(100vw-32px))] rounded-3xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-brand-navy/40"
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h3 id="lupa-judul" className="text-lg font-semibold">
              {step === "done" ? "Password berhasil diganti" : "Atur ulang password"}
            </h3>
            {step !== "done" && (
              <p className="text-xs font-semibold text-ink-muted">Langkah {step === "email" ? 1 : 2} dari 2</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={close}
            className="-mt-2 -mr-2 flex size-11 items-center justify-center rounded-xl text-ink-muted hover:bg-canvas"
          >
            <Icon name="close" />
          </button>
        </div>

        {step === "email" && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void requestCode();
            }}
          >
            <p className="text-sm text-ink-muted">
              Masukkan email akun Anda. Kami akan mengirim <strong className="text-ink">kode verifikasi 6 angka</strong> ke email tersebut untuk membuat password baru.
            </p>
            <label className="flex flex-col gap-2 text-sm font-bold">
              Email akun
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                autoComplete="email"
                inputMode="email"
                className={inputClass}
              />
              {fieldErrors.email && <span className="text-[13px] font-semibold text-danger">{fieldErrors.email}</span>}
            </label>
            {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white disabled:opacity-60"
            >
              <Icon name="mail" size={18} />
              {busy ? "Mengirim…" : "Kirim kode ke email"}
            </button>
          </form>
        )}

        {step === "code" && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            <p className="rounded-2xl bg-brand-blue-soft p-3.5 text-sm text-brand-blue-deep">
              Jika <strong>{email.trim().toLowerCase()}</strong> terdaftar, kode sudah dikirim ke email tersebut. Cek juga folder <strong>Spam</strong> atau <strong>Promosi</strong>. Kode berlaku {ttlMinutes} menit.
            </p>
            <label className="flex flex-col gap-2 text-sm font-bold">
              Kode verifikasi
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6 angka"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="\d{6}"
                className={`${inputClass} text-center text-xl font-bold tracking-[0.5em]`}
              />
              {fieldErrors.code && <span className="text-[13px] font-semibold text-danger">{fieldErrors.code}</span>}
            </label>
            <label className="flex flex-col gap-2 text-sm font-bold">
              Password baru
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  className={`${inputClass} w-full pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                  className="absolute inset-y-0 right-1 flex w-10 items-center justify-center text-ink-muted"
                >
                  <Icon name="eye" size={18} />
                </button>
              </div>
              <span className="text-xs font-normal text-ink-muted">Minimal 10 karakter, ada huruf besar, huruf kecil, dan angka.</span>
              {fieldErrors.password && <span className="text-[13px] font-semibold text-danger">{fieldErrors.password}</span>}
            </label>
            <label className="flex flex-col gap-2 text-sm font-bold">
              Ulangi password baru
              <input
                type={showPassword ? "text" : "password"}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className={inputClass}
              />
              {fieldErrors.confirmPassword && <span className="text-[13px] font-semibold text-danger">{fieldErrors.confirmPassword}</span>}
            </label>
            {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white disabled:opacity-60"
            >
              <Icon name="lock" size={18} />
              {busy ? "Menyimpan…" : "Simpan password baru"}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setError("");
                  setFieldErrors({});
                }}
                className="font-semibold text-ink-muted hover:text-ink"
              >
                Ganti email
              </button>
              <button
                type="button"
                disabled={busy || resendIn > 0}
                onClick={() => void requestCode()}
                className="font-semibold text-brand-blue disabled:text-ink-muted"
              >
                {resendIn > 0 ? `Kirim ulang kode (${resendIn} dtk)` : "Kirim ulang kode"}
              </button>
            </div>
            {whatsappHref && (
              <p className="text-xs text-ink-muted">
                Tidak menerima email?{" "}
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-blue hover:underline">
                  Hubungi panitia via WhatsApp
                </a>
              </p>
            )}
          </form>
        )}

        {step === "done" && (
          <div className="flex flex-col gap-4">
            <p className="flex items-start gap-3 rounded-2xl bg-success-soft p-3.5 text-sm text-success">
              <Icon name="check" size={18} className="mt-0.5 flex-none" />
              Password akun Anda sudah diganti dan semua perangkat lain otomatis keluar. Silakan masuk dengan password baru.
            </p>
            <button
              type="button"
              onClick={close}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white"
            >
              Masuk sekarang
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

function Field({
  id,
  label,
  error,
  icon,
  trailing,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  icon: "mail" | "lock";
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <div
        className={
        "flex h-[50px] items-center gap-3 rounded-2xl border bg-[#f4f6fc] px-4 text-[#14183a] transition focus-within:border-brand-blue focus-within:ring-3 focus-within:ring-brand-blue/20 dark:bg-[#111b4a] dark:text-[#F8FAFC] dark:focus-within:border-[#44c6ed] dark:focus-within:ring-[#44c6ed]/20 " +
          (error ? "border-danger" : "border-[#e2e7f4] dark:border-[rgba(80,110,220,0.35)]")
        }
      >
        <Icon name={icon} size={18} className="flex-none text-[#8a90a6] dark:text-[#A8B2CC]" />
        {children}
        {trailing}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

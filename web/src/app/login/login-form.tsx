"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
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

type ForgotStep = "email" | "code" | "password" | "done";
type ApiError = { error?: { message?: string; fields?: Record<string, string> }; retryAfterSeconds?: number };

class ApiRequestError extends Error {
  constructor(message: string, readonly fields?: Record<string, string>) {
    super(message);
    this.name = "ApiRequestError";
  }
}

const inputClass =
  "h-12 rounded-xl border border-line bg-surface px-3.5 text-[15px] font-normal outline-none focus:border-brand-blue";

function ForgotPasswordDialog({
  dialogRef,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) {
  const [step, setStep] = useState<ForgotStep>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState<string[]>(Array.from({ length: 6 }, () => ""));
  const codeInputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [resendIn, setResendIn] = useState(0);
  const [ttlMinutes, setTtlMinutes] = useState(10);
  const reduceMotion = useReducedMotion();
  const passwordRequirements = [
    { label: "Minimal 10 karakter", met: password.length >= 10 },
    { label: "Maksimal 128 karakter", met: password.length <= 128 },
    { label: "Mengandung huruf besar", met: /[A-Z]/.test(password) },
    { label: "Mengandung huruf kecil", met: /[a-z]/.test(password) },
    { label: "Mengandung angka", met: /[0-9]/.test(password) },
  ];
  const passwordIsValid = passwordRequirements.every((requirement) => requirement.met);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const codeIsComplete = code.every(Boolean);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step === "code") codeInputsRef.current[0]?.focus();
    if (step === "password") passwordInputRef.current?.focus();
  }, [step]);

  const post = async (url: string, body: unknown) => {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await readJson<ApiError & { resendSeconds?: number; ttlMinutes?: number }>(response);
    if (!response.ok) {
      setFieldErrors(data.error?.fields ?? {});
      if (response.status === 429) {
        const retryAfter = Number(data.retryAfterSeconds ?? response.headers.get("Retry-After"));
        if (Number.isFinite(retryAfter) && retryAfter > 0) setResendIn(retryAfter);
      }
      throw new ApiRequestError(data.error?.message ?? "Permintaan gagal. Coba lagi.", data.error?.fields);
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
      setCode(Array.from({ length: 6 }, () => ""));
      setResendIn(data.resendSeconds ?? 60);
      setTtlMinutes(Number(data.ttlMinutes) || 10);
      setPassword("");
      setConfirmPassword("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Permintaan gagal.");
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/reset-password", { action: "verify", email, code: code.join("") });
      setStep("password");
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
      await post("/api/auth/reset-password", { email, code: code.join(""), password, confirmPassword });
      setStep("done");
      const loginEmail = document.getElementById("email") as HTMLInputElement | null;
      if (loginEmail) loginEmail.value = email.trim().toLowerCase();
    } catch (e) {
      if (e instanceof ApiRequestError && e.fields?.code) setStep("code");
      setError(e instanceof Error ? e.message : "Permintaan gagal.");
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    dialogRef.current?.close();
    if (step === "done") {
      setStep("email");
      setEmail("");
      setCode(Array.from({ length: 6 }, () => ""));
      setPassword("");
      setConfirmPassword("");
      setError("");
      setFieldErrors({});
      window.setTimeout(() => document.getElementById("email")?.focus(), 0);
    }
  };

  const startOverWithEmail = () => {
    setStep("email");
    setCode(Array.from({ length: 6 }, () => ""));
    setPassword("");
    setConfirmPassword("");
    setResendIn(0);
    setError("");
    setFieldErrors({});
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
            {(step === "code" || step === "password") && (
              <p className="text-xs font-semibold text-ink-muted">
                Tahap {step === "code" ? 1 : 2} dari 2 · {step === "code" ? "Verifikasi kode" : "Password baru"}
              </p>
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

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.18 }}
          >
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
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFieldErrors((current) => ({ ...current, email: "" }));
                    }}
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
                  disabled={busy || resendIn > 0}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white disabled:opacity-60"
                >
                  <Icon name="mail" size={18} />
                  {busy ? "Mengirim…" : resendIn > 0 ? `Coba lagi (${resendIn} dtk)` : "Kirim kode ke email"}
                </button>
              </form>
            )}

            {step === "code" && (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void verifyCode();
                }}
              >
                <p className="rounded-2xl bg-brand-blue-soft p-3.5 text-sm text-brand-blue-deep">
                  Jika <strong>{email.trim().toLowerCase()}</strong> terdaftar, kode sudah dikirim ke email tersebut. Cek juga folder <strong>Spam</strong> atau <strong>Promosi</strong>. Kode berlaku {ttlMinutes} menit.
                </p>
                <div className="flex flex-col gap-2 text-sm font-bold">
                  <span>Kode verifikasi</span>
                  <div role="group" aria-label="Kode verifikasi, enam digit" className="flex justify-between gap-2">
                    {code.map((digit, index) => (
                      <input
                        key={index}
                        ref={(element) => { codeInputsRef.current[index] = element; }}
                        required
                        aria-label={`Digit ${index + 1} dari 6`}
                        value={digit}
                        onChange={(event) => {
                          const entered = event.currentTarget.value.replace(/\D/g, "");
                          setError("");
                          setFieldErrors((current) => ({ ...current, code: "" }));
                          if (entered.length > 1) {
                            const digits = entered.slice(0, 6);
                            setCode(Array.from({ length: 6 }, (_, position) => digits[position] ?? ""));
                            codeInputsRef.current[Math.min(digits.length, 5)]?.focus();
                            return;
                          }
                          const nextDigit = entered.slice(-1);
                          setCode((current) => current.map((value, position) => position === index ? nextDigit : value));
                          if (nextDigit) codeInputsRef.current[Math.min(index + 1, 5)]?.focus();
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Backspace" && !digit && index > 0) codeInputsRef.current[index - 1]?.focus();
                          if (event.key === "ArrowLeft" && index > 0) codeInputsRef.current[index - 1]?.focus();
                          if (event.key === "ArrowRight" && index < 5) codeInputsRef.current[index + 1]?.focus();
                        }}
                        onPaste={(event) => {
                          const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                          if (!pasted) return;
                          event.preventDefault();
                          setError("");
                          setFieldErrors((current) => ({ ...current, code: "" }));
                          setCode(Array.from({ length: 6 }, (_, position) => pasted[position] ?? ""));
                          codeInputsRef.current[Math.min(pasted.length, 5)]?.focus();
                        }}
                        type="text"
                        maxLength={1}
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        inputMode="numeric"
                        pattern="\d"
                        className={`${inputClass} h-12 min-w-0 flex-1 px-1 text-center text-xl font-bold`}
                      />
                    ))}
                  </div>
                  {fieldErrors.code && <span className="text-[13px] font-semibold text-danger">{fieldErrors.code}</span>}
                </div>
                {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
                <button
                  type="submit"
                  disabled={busy || !codeIsComplete}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white disabled:opacity-60"
                >
                  <Icon name="check" size={18} />
                  {busy ? "Memverifikasi…" : "Verifikasi Kode"}
                </button>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <button
                    type="button"
                    onClick={startOverWithEmail}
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

            {step === "password" && (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void confirm();
                }}
              >
                <p role="status" className="rounded-2xl bg-success-soft p-3.5 text-sm text-success">
                  Kode berhasil diverifikasi. Buat password baru untuk akun <strong>{email.trim().toLowerCase()}</strong>.
                </p>
                <label className="flex flex-col gap-2 text-sm font-bold">
                  Password baru
                  <div className="relative">
                    <input
                      ref={passwordInputRef}
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError("");
                        setFieldErrors((current) => ({ ...current, password: "" }));
                      }}
                      autoComplete="new-password"
                      aria-invalid={!!fieldErrors.password}
                      className={`${inputClass} w-full pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                      className="absolute inset-y-0 right-1 flex w-10 items-center justify-center text-ink-muted"
                    >
                      <Icon name={showPassword ? "eyeOff" : "eye"} size={18} />
                    </button>
                  </div>
                  {fieldErrors.password && <span className="text-[13px] font-semibold text-danger">{fieldErrors.password}</span>}
                </label>
                <ul aria-label="Persyaratan password" className="grid gap-1 text-xs">
                  {passwordRequirements.map((requirement) => (
                    <li key={requirement.label} className={`flex items-center gap-2 ${requirement.met ? "text-success" : "text-ink-muted"}`}>
                      <span className={`flex size-4 items-center justify-center rounded-full ${requirement.met ? "bg-success-soft" : "border border-line"}`}>
                        {requirement.met && <Icon name="check" size={12} />}
                      </span>
                      {requirement.label}
                    </li>
                  ))}
                </ul>
                <label className="flex flex-col gap-2 text-sm font-bold">
                  Konfirmasi password baru
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setError("");
                      setFieldErrors((current) => ({ ...current, confirmPassword: "" }));
                    }}
                    autoComplete="new-password"
                    aria-invalid={!!fieldErrors.confirmPassword || (!!confirmPassword && !passwordsMatch)}
                    className={inputClass}
                  />
                  {confirmPassword && (
                    <span className={`text-xs font-semibold ${passwordsMatch ? "text-success" : "text-danger"}`}>
                      {passwordsMatch ? "Password cocok." : "Password belum cocok."}
                    </span>
                  )}
                  {fieldErrors.confirmPassword && <span className="text-[13px] font-semibold text-danger">{fieldErrors.confirmPassword}</span>}
                </label>
                {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
                <button
                  type="submit"
                  disabled={busy || !passwordIsValid || !passwordsMatch}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white disabled:opacity-60"
                >
                  <Icon name="lock" size={18} />
                  {busy ? "Menyimpan…" : "Simpan Password Baru"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("code");
                    setError("");
                    setFieldErrors({});
                  }}
                  className="min-h-10 text-sm font-semibold text-brand-blue hover:underline"
                >
                  Kembali ke verifikasi kode
                </button>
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
          </motion.div>
        </AnimatePresence>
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

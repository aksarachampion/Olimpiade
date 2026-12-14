"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { login, type LoginState } from "@/server/auth/actions";
import { Icon } from "@/components/ui/icon";
import { getAdminWhatsAppHref } from "@/lib/admin-whatsapp";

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

function ForgotPasswordDialog({
  dialogRef,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [message, setMessage] = useState("");

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lupa-judul"
      className="m-auto w-[min(420px,calc(100vw-32px))] rounded-3xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-brand-navy/40"
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 id="lupa-judul" className="text-lg font-semibold">
            Atur ulang password
          </h3>
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => dialogRef.current?.close()}
            className="-mt-2 -mr-2 flex size-11 items-center justify-center rounded-xl text-ink-muted hover:bg-canvas"
          >
            <Icon name="close" />
          </button>
        </div>

        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!email.trim() || !fullName.trim()) {
              setMessage("Isi email akun dan nama lengkap terlebih dahulu.");
              return;
            }
            const href = getAdminWhatsAppHref(
              `Halo Panitia Aksara Champion, saya lupa password akun saya.\nEmail akun: ${email.trim()}\nNama lengkap: ${fullName.trim()}\nMohon bantuan reset password. Terima kasih.`,
            );
            if (href) {
              window.open(href, "_blank", "noopener,noreferrer");
              setMessage("WhatsApp panitia dibuka di tab baru. Kirim pesannya, lalu tunggu balasan berisi password sementara.");
            } else {
              setMessage("Nomor WhatsApp panitia belum tersedia di situs. Hubungi panitia lewat kontak resmi dengan menyebutkan email akun dan nama lengkap Anda.");
            }
          }}
        >
          <div className="flex flex-col gap-2 text-sm text-ink-muted">
            <p>Reset password dibantu oleh panitia lewat WhatsApp:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Hubungi panitia via WhatsApp dengan menyebutkan <strong className="text-ink">email akun</strong> dan <strong className="text-ink">nama lengkap</strong> Anda.</li>
              <li>Setelah data dicocokkan, panitia mengirim <strong className="text-ink">password sementara</strong>.</li>
              <li>Masuk dengan password sementara, lalu segera ganti password di menu <strong className="text-ink">Pengaturan Akun</strong>.</li>
            </ol>
            <p>Panitia tidak akan pernah meminta password lama Anda.</p>
          </div>
          <label className="flex flex-col gap-2 text-sm font-bold">
            Email akun
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              autoComplete="email"
              className="h-12 rounded-xl border border-line px-3.5 text-[15px] font-normal outline-none focus:border-brand-blue"
            />
          </label>
          <label className="flex flex-col gap-2 text-sm font-bold">
            Nama lengkap
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Sesuai data pendaftaran"
              autoComplete="name"
              maxLength={100}
              className="h-12 rounded-xl border border-line px-3.5 text-[15px] font-normal outline-none focus:border-brand-blue"
            />
          </label>
          {message && <p role="status" className="text-sm text-ink-muted">{message}</p>}
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-navy text-sm font-bold text-white"
          >
            <Icon name="chat" size={18} />
            Hubungi panitia via WhatsApp
          </button>
        </form>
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

"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { register, type RegisterState } from "@/server/auth/actions";
import { changeRegistrationLevel, getRegistrationLevelOption, registrationLevelOptions } from "@/lib/registration-levels";
import { LEGAL_PATHS } from "@/lib/legal";

const initialState: RegisterState = {};
const fieldClass = "h-[50px] w-full rounded-2xl border border-[#e2e7f4] bg-[#f4f6fc] px-4 text-[15px] text-[#14183a] outline-none placeholder:text-[#9aa0b4] focus:border-brand-blue focus:ring-3 focus:ring-brand-blue/20 dark:border-[rgba(80,110,220,0.35)] dark:bg-[#111b4a] dark:text-[#F8FAFC] dark:placeholder:text-[#A8B2CC]/70 dark:focus:border-[#44c6ed]";
const universityOptions = ["Universitas Indonesia", "Universitas Gadjah Mada", "Institut Teknologi Bandung", "Universitas Airlangga", "Universitas Brawijaya", "Universitas Negeri Yogyakarta", "Politeknik Negeri Jakarta"];
export function RegisterForm() {
  const [state, action, pending] = useActionState(register, initialState);
  const [levelCode, setLevelCode] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const selectedChoice = getRegistrationLevelOption(levelCode);
  const institutions = useMemo(() => selectedChoice?.kind === "university" ? universityOptions : [], [selectedChoice]);
  const checks = [/[A-Z]/.test(password), /[a-z]/.test(password), /[0-9]/.test(password)];

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="mb-1 flex flex-col gap-1.5">
        <h2 className="text-[34px] font-bold tracking-[-0.03em] text-[#14183a] dark:text-[#F8FAFC]">Buat akun peserta</h2>
        <p className="text-[17px] text-[#5b6075] dark:text-[#A8B2CC]">Lengkapi data agar dapat mendaftar Olimpiade.</p>
      </div>
      {state.error && <p role="alert" className="rounded-xl border border-danger/40 bg-danger/15 px-3.5 py-3 text-sm text-danger">{state.error}</p>}
      <Field label="Email" name="email" type="email" error={state.fieldErrors?.email} autoComplete="email" />
      <Field label="Nama Lengkap" name="name" error={state.fieldErrors?.name} autoComplete="name" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tanggal Lahir" name="birthDate" type="date" error={state.fieldErrors?.birthDate} />
        <Field label="Nomor HP / WhatsApp" name="whatsappNumber" type="tel" error={state.fieldErrors?.whatsappNumber} autoComplete="tel" inputMode="tel" pattern="[+]?[0-9 ().-]{8,30}" />
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">Jenis Kelamin
        <select name="gender" defaultValue="" required aria-invalid={!!state.fieldErrors?.gender} className={fieldClass}>
          <option value="" disabled>Pilih jenis kelamin</option>
          <option value="MALE">Laki-laki</option>
          <option value="FEMALE">Perempuan</option>
        </select>
        {state.fieldErrors?.gender && <span className="text-xs text-danger">{state.fieldErrors.gender}</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">Alamat
        <textarea name="address" required autoComplete="street-address" aria-invalid={!!state.fieldErrors?.address} className="min-h-28 w-full rounded-2xl border border-[#e2e7f4] bg-[#f4f6fc] px-4 py-3 text-[16px] text-[#14183a] outline-none placeholder:text-[#9aa0b4] focus:border-brand-blue focus:ring-3 focus:ring-brand-blue/20 dark:border-[rgba(80,110,220,0.35)] dark:bg-[#111b4a] dark:text-[#F8FAFC] dark:placeholder:text-[#A8B2CC]/70 dark:focus:border-[#44c6ed]" />
        {state.fieldErrors?.address && <span className="text-xs text-danger">{state.fieldErrors.address}</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">Jenjang Pendidikan
        <select name="educationLevelCode" value={levelCode} onChange={(event) => { const next = changeRegistrationLevel(schoolName, event.target.value); setLevelCode(next.levelCode); setSchoolName(next.institutionName); }} className={fieldClass} required aria-invalid={!!state.fieldErrors?.educationLevelCode}>
          <option value="" disabled className="text-ink">Pilih jenjang</option>
          {registrationLevelOptions.map((choice) => <option key={choice.code} value={choice.code} className="text-ink">{choice.label}</option>)}
        </select>
        {state.fieldErrors?.educationLevelCode && <span className="text-xs text-danger">{state.fieldErrors.educationLevelCode}</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">{selectedChoice?.institutionLabel ?? "Asal Sekolah"}
        <input name="schoolName" value={schoolName} onChange={(event) => setSchoolName(event.target.value)} list="institution-options" placeholder={selectedChoice?.institutionPlaceholder ?? "Pilih jenjang terlebih dahulu"} disabled={!selectedChoice} required minLength={2} maxLength={180} autoComplete="organization" className={fieldClass} aria-invalid={!!state.fieldErrors?.schoolName} />
        <datalist id="institution-options">{institutions.map((name) => <option value={name} key={name} />)}</datalist>
        {state.fieldErrors?.schoolName && <span className="text-xs text-danger">{state.fieldErrors.schoolName}</span>}
        {selectedChoice && <span className="text-xs font-normal text-[#5b6075] dark:text-[#A8B2CC]">{institutions.length ? "Pilih saran atau ketik nama universitas secara manual." : "Direktori sekolah belum tersedia; ketik nama asal sekolah secara manual."}</span>}
      </label>
      <PasswordField label="Password" name="password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((v) => !v)} error={state.fieldErrors?.password} />
      <p className="-mt-3 text-xs text-[#5b6075] dark:text-[#A8B2CC]">Password harus terdiri dari huruf besar, huruf kecil, dan angka.</p>
      <ul className="-mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-live="polite">
        {["Huruf besar", "Huruf kecil", "Angka"].map((label, index) => <li key={label} className={checks[index] ? "text-green-600 dark:text-green-300" : "text-[#5b6075] dark:text-[#A8B2CC]"}>{checks[index] ? "✓" : "○"} {label}</li>)}
      </ul>
      <PasswordField label="Ulangi Password" name="confirmPassword" value={confirmPassword} onChange={setConfirmPassword} visible={showConfirm} onToggle={() => setShowConfirm((v) => !v)} error={state.fieldErrors?.confirmPassword} />
      {confirmPassword && <p className={`-mt-3 text-xs ${password === confirmPassword ? "text-green-600 dark:text-green-300" : "text-danger"}`} aria-live="polite">{password === confirmPassword ? "Password cocok." : "Password belum sama."}</p>}
      <p className="text-xs leading-relaxed text-[#5b6075] dark:text-[#A8B2CC]">Dengan membuat akun, Anda menyetujui <Link href={LEGAL_PATHS.terms} target="_blank" className="font-semibold text-[#2f4bf0] underline underline-offset-2 dark:text-[#D8FF35]">Syarat &amp; Ketentuan</Link> serta <Link href={LEGAL_PATHS.privacy} target="_blank" className="font-semibold text-[#2f4bf0] underline underline-offset-2 dark:text-[#D8FF35]">Kebijakan Privasi</Link> Aksara Champion. Peserta di bawah umur mendaftar dengan persetujuan orang tua/wali.</p>
      <button type="submit" disabled={pending || !!state.success} className="mt-2 inline-flex min-h-[52px] items-center justify-center rounded-2xl bg-[#2f4bf0] px-5 text-[17px] font-bold text-white shadow-[0_14px_30px_-12px_rgba(47,75,240,0.6)] transition hover:bg-[#2640e0] dark:bg-[linear-gradient(90deg,#2f4bf0,#33a4fa)] dark:shadow-[0_14px_30px_-12px_rgba(51,164,250,0.55)] dark:hover:bg-[linear-gradient(90deg,#2640e0,#2a95f0)] disabled:opacity-60">
        {pending ? "Membuat akun…" : "Buat akun"}
      </button>
      {state.success && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="fixed inset-0 z-50 grid place-items-center bg-black/65 p-4" role="presentation">
          <motion.section initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.22, ease: "easeOut" }} role="dialog" aria-modal="true" aria-labelledby="register-success-title" className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-[#e2e7f4] bg-white p-6 text-center text-[#14183a] shadow-2xl sm:p-8 dark:border-[rgba(80,110,220,0.35)] dark:bg-[#151d48] dark:text-[#F8FAFC]">
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" className="size-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>
            </span>
            <h3 id="register-success-title" className="mt-4 text-2xl font-bold text-emerald-400">Pendaftaran Berhasil!</h3>
            <p className="mt-3 text-sm leading-relaxed text-[#5b6075] dark:text-[#A8B2CC]">Akun Anda telah berhasil dibuat. Silakan login untuk mengakses seluruh fitur Aksara Champion.</p>
            <p className="mt-3 rounded-xl bg-[#f4f6fc] px-4 py-3 text-sm leading-relaxed text-[#5b6075] dark:bg-[#111b4a] dark:text-[#A8B2CC]">Gunakan alamat email dan kata sandi yang sudah Anda daftarkan untuk masuk.</p>
            <Link href="/login" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#2f4bf0] px-5 text-[17px] font-bold text-white transition hover:bg-[#2640e0] dark:bg-[linear-gradient(90deg,#2f4bf0,#33a4fa)] dark:hover:bg-[linear-gradient(90deg,#2640e0,#2a95f0)]">Login Sekarang</Link>
          </motion.section>
        </motion.div>
      )}
    </form>
  );
}

function Field({ label, name, type = "text", autoComplete, error, inputMode, pattern }: { label: string; name: string; type?: string; autoComplete?: string; error?: string; inputMode?: "tel"; pattern?: string }) {
  return <label className="flex flex-col gap-1.5 text-sm font-semibold">{label}<input name={name} type={type} autoComplete={autoComplete} inputMode={inputMode} pattern={pattern} className={fieldClass} aria-invalid={!!error} required />{error && <span className="text-xs text-danger">{error}</span>}</label>;
}

function PasswordField({ label, name, value, onChange, visible, onToggle, error }: { label: string; name: string; value: string; onChange: (value: string) => void; visible: boolean; onToggle: () => void; error?: string }) {
  return <label className="flex flex-col gap-1.5 text-sm font-semibold">{label}<span className="relative"><input name={name} type={visible ? "text" : "password"} value={value} onChange={(event) => onChange(event.target.value)} autoComplete="new-password" minLength={10} maxLength={128} className={`${fieldClass} pr-20`} aria-invalid={!!error} required /><button type="button" onClick={onToggle} className="absolute inset-y-0 right-3 text-xs font-semibold text-[#5b6075] underline dark:text-[#A8B2CC]">{visible ? "Sembunyikan" : "Lihat"}</button></span>{error && <span className="text-xs text-danger">{error}</span>}</label>;
}

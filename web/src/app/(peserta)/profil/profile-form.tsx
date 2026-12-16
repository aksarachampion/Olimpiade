"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { LEGAL_PATHS } from "@/lib/legal";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { z } from "zod";
import { readJson } from "@/lib/read-json";
import { Icon } from "@/components/ui/icon";
import { Badge, Button, Card, Note, cx } from "@/components/ui/primitives";
import { roleLabel, type SessionUser } from "@/components/layout/session-user";
import {
  jenjangOptions,
  type JenjangId,
  type ProfileData,
} from "@/lib/sample/profil";
import {
  ADDRESS_MAX,
  ADDRESS_MIN,
  PERSON_NAME_MAX,
  SCHOOL_MAX,
  SCHOOL_MIN,
  personNameSchema,
} from "@/lib/registration-validation";

/* ---------- Validasi (FSD C.3 M-03, sama dengan registrasi FC-02) ---------- */

/** Normalisasi nomor WhatsApp ke format +62. */
function normalizeWhatsapp(raw: string) {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

const schema = z.object({
  fullName: personNameSchema,
  gender: z.enum(["MALE", "FEMALE"]).or(z.literal("")),
  address: z
    .string()
    .trim()
    .min(ADDRESS_MIN, `Alamat minimal ${ADDRESS_MIN} karakter. Sertakan jalan, kota, dan provinsi.`)
    .max(ADDRESS_MAX, `Alamat maksimal ${ADDRESS_MAX} karakter.`),
  whatsapp: z
    .string()
    .trim()
    .min(1, "Nomor WhatsApp wajib diisi.")
    .refine((v) => /^628\d{7,12}$/.test(normalizeWhatsapp(v)), {
      message: "Nomor tidak valid. Gunakan format 08xx atau +628xx (10–15 digit).",
    }),
  school: z
    .string()
    .trim()
    .min(SCHOOL_MIN, `Nama sekolah/kampus minimal ${SCHOOL_MIN} karakter.`)
    .max(SCHOOL_MAX, `Nama sekolah/kampus maksimal ${SCHOOL_MAX} karakter.`),
  jenjang: z.enum(["SD", "SMP", "SMA", "PT"], { message: "Pilih jenjang." }),
  grade: z.string(),
});

type FieldKey = keyof ProfileData;
type Errors = Partial<Record<FieldKey, string>>;

function validateField(key: FieldKey, value: string): string | undefined {
  const r = schema.shape[key].safeParse(value);
  return r.success ? undefined : r.error.issues[0]?.message;
}

const fieldLabels: Record<FieldKey, string> = {
  fullName: "Nama lengkap",
  gender: "Jenis kelamin",
  address: "Alamat lengkap",
  whatsapp: "Nomor WhatsApp",
  school: "Asal sekolah/kampus",
  jenjang: "Jenjang",
  grade: "Kelas/semester",
};

const completenessKeys: FieldKey[] = [
  "fullName",
  "address",
  "whatsapp",
  "school",
  "jenjang",
  "grade",
];

function initialsOf(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

/* ---------- Riwayat lomba ---------- */

export type Participation = {
  id: string;
  eventName: string;
  eventDate: string | null;
  type: "FREE" | "VIP";
  status: string;
  subjects: number;
};

const participationStatus: Record<string, { label: string; tone: "green" | "amber" | "red" | "gray" }> = {
  ACTIVE: { label: "Aktif", tone: "green" },
  AWAITING_PAYMENT: { label: "Menunggu pembayaran", tone: "amber" },
  PENDING_REVIEW: { label: "Sedang diverifikasi", tone: "amber" },
  REJECTED: { label: "Perlu perbaikan", tone: "red" },
};

/* ---------- Komponen utama ---------- */

type SaveState = "idle" | "saving" | "saved" | "error";

export function ProfileForm({
  email,
  role,
  memberSince,
  participations = [],
  initial,
  levelIds,
  educationLockedUntil,
  hasProfile = true,
}: {
  email: string;
  role: SessionUser["role"];
  memberSince: string;
  /** Event yang sudah didaftarkan peserta (tanpa draf/batal). */
  participations?: Participation[];
  initial: ProfileData;
  /** ID jenjang di database untuk tiap pilihan jenjang form. */
  levelIds: Partial<Record<JenjangId, string>>;
  /** ISO tanggal ketika jenjang/kelas boleh diubah lagi; null = boleh sekarang. */
  educationLockedUntil: string | null;
  /** false = profil belum pernah dibuat; persetujuan privasi wajib dicentang saat simpan pertama. */
  hasProfile?: boolean;
}) {
  const reduce = useReducedMotion();
  const [saved, setSaved] = useState<ProfileData>(initial);
  const [values, setValues] = useState<ProfileData>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<SaveState>("idle");
  const [serverError, setServerError] = useState("");
  const [profileExists, setProfileExists] = useState(hasProfile);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<string | null>(educationLockedUntil);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  const jenjang = jenjangOptions.find((j) => j.id === values.jenjang);
  const dirty = completenessKeys.some((k) => values[k] !== saved[k]);

  const complete = completenessKeys.filter((k) =>
    k === "grade" ? values.grade !== "" : !validateField(k, values[k]),
  );
  const missing = completenessKeys.filter((k) => !complete.includes(k));
  const pct = Math.round((complete.length / completenessKeys.length) * 100);

  const update = (key: FieldKey, value: string) => {
    setValues((v) => {
      const next = { ...v, [key]: value };
      // Kelas mengikuti jenjang: kosongkan bila tidak lagi valid.
      if (key === "jenjang") {
        const opt = jenjangOptions.find((j) => j.id === value);
        if (!opt?.grades.includes(next.grade)) next.grade = "";
      }
      return next;
    });
    if (errors[key]) setErrors((e) => ({ ...e, [key]: validateField(key, value) }));
    if (status !== "idle" && status !== "saving") setStatus("idle");
  };

  const blur = (key: FieldKey) =>
    setErrors((e) => ({ ...e, [key]: validateField(key, values[key]) }));

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: Errors = {};
    for (const k of completenessKeys) next[k] = validateField(k, values[k]);
    setErrors(next);
    const firstError = completenessKeys.find((k) => next[k]);
    if (firstError) {
      setStatus("error");
      document.getElementById(`profil-${firstError}`)?.focus();
      return;
    }
    if (!profileExists && !privacyConsent) {
      setServerError("Centang persetujuan kebijakan privasi untuk menyimpan profil pertama kali.");
      setStatus("error");
      document.getElementById("profil-privacy")?.focus();
      return;
    }
    const clean: ProfileData = {
      ...values,
      fullName: values.fullName.trim().replace(/\s+/g, " "),
      address: values.address.trim(),
      school: values.school.trim(),
      whatsapp: "+" + normalizeWhatsapp(values.whatsapp),
    };
    const educationLevelId = levelIds[clean.jenjang as JenjangId];
    if (!educationLevelId) {
      setServerError("Jenjang belum tersedia di sistem. Hubungi administrator.");
      setStatus("error");
      return;
    }
    setStatus("saving");
    setServerError("");
    fetch("/api/user/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: clean.fullName,
        ...(clean.gender ? { gender: clean.gender } : {}),
        address: clean.address,
        whatsappNumber: clean.whatsapp,
        schoolName: clean.school,
        educationLevelId,
        grade: clean.grade,
        ...(profileExists ? {} : { privacyConsent: true }),
      }),
    })
      .then(async (response) => {
        const body = await readJson<{ profile?: { educationChangeAvailableAt?: string | null } }>(response);
        if (!response.ok) throw new Error(body.error?.message ?? "Profil gagal disimpan.");
        setValues(clean);
        setSaved(clean);
        setProfileExists(true);
        setLockedUntil(body.profile?.educationChangeAvailableAt ?? null);
        setStatus("saved");
      })
      .catch((cause: unknown) => {
        setServerError(cause instanceof Error ? cause.message : "Profil gagal disimpan.");
        setStatus("error");
      });
  };

  const reset = () => {
    setValues(saved);
    setErrors({});
    setStatus("idle");
  };

  const errorCount = Object.values(errors).filter(Boolean).length;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
      {/* Ringkasan: di atas pada mobile, di samping pada desktop. */}
      <aside className="flex flex-col gap-5 xl:sticky xl:top-4 xl:order-2">
        <Card className="overflow-hidden p-0! sm:p-0!">
          <div className="relative h-24 bg-[linear-gradient(120deg,var(--color-brand-blue)_0%,var(--color-brand-sky)_100%)]" aria-hidden="true">
            <span className="absolute -right-6 -top-8 size-28 rounded-full bg-white/15" />
            <span className="absolute right-16 top-10 size-14 rounded-full bg-brand-lime/40" />
            <span className="absolute -left-4 bottom-[-28px] size-20 rounded-full bg-white/10" />
          </div>
          <div className="flex flex-col items-center gap-4 px-5 pb-5 text-center sm:px-6 sm:pb-6">
            <span className="relative z-10 -mt-11 flex size-[88px] items-center justify-center rounded-full bg-brand-blue-soft text-3xl font-semibold tracking-tight text-brand-blue-deep ring-[5px] ring-surface">
              {initialsOf(saved.fullName)}
            </span>
            <div className="flex min-w-0 flex-col items-center gap-1">
              <p className="max-w-full truncate text-lg font-semibold tracking-tight">{saved.fullName}</p>
              <p className="max-w-full truncate text-[13px] text-ink-muted">{email}</p>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                <Badge tone="lime">{roleLabel[role]}</Badge>
                {jenjangOptions.find((j) => j.id === saved.jenjang) && (
                  <Badge tone="blue">
                    {jenjangOptions.find((j) => j.id === saved.jenjang)?.label}
                    {saved.grade ? ` · ${jenjangOptions.find((j) => j.id === saved.jenjang)?.gradeLabel} ${saved.grade}` : ""}
                  </Badge>
                )}
              </div>
            </div>
            <dl className="flex w-full flex-col gap-2.5 border-t border-line-soft pt-4 text-left">
              <div className="flex items-center gap-3">
                <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-canvas text-ink-muted"><Icon name="book" size={16} /></span>
                <div className="flex min-w-0 flex-col">
                  <dt className="text-xs text-ink-muted">Asal sekolah/kampus</dt>
                  <dd className="truncate text-sm font-semibold">{saved.school || "—"}</dd>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-canvas text-ink-muted"><Icon name="calendar" size={16} /></span>
                <div className="flex min-w-0 flex-col">
                  <dt className="text-xs text-ink-muted">Bergabung sejak</dt>
                  <dd className="text-sm font-semibold">{memberSince}</dd>
                </div>
              </div>
            </dl>
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-base font-semibold tracking-tight">Lomba yang diikuti</h2>
              <p className="text-[13px] text-ink-muted">
                {participations.length === 0
                  ? "Belum ada event yang kamu ikuti."
                  : `${participations.length} event · ${participations.reduce((n, p) => n + p.subjects, 0)} mapel`}
              </p>
            </div>
            <span className="flex size-10 flex-none items-center justify-center rounded-2xl bg-brand-lime-soft text-brand-navy"><Icon name="medal" size={18} /></span>
          </div>
          {participations.length === 0 ? (
            <Link href="/event" className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-dashed border-line px-4 text-sm font-semibold text-brand-blue transition hover:bg-brand-blue-tint">
              <Icon name="plus" size={16} /> Lihat event yang dibuka
            </Link>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {participations.map((p) => {
                const st = participationStatus[p.status] ?? { label: p.status, tone: "gray" as const };
                return (
                  <li key={p.id}>
                    <Link href="/kompetisi" className="flex flex-col gap-2 rounded-2xl border border-line-soft p-3.5 transition hover:border-brand-blue/40 hover:bg-brand-blue-tint">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 text-sm font-semibold leading-snug text-ink">{p.eventName}</span>
                        <Badge tone={p.type === "VIP" ? "navy" : "gray"} className="flex-none">{p.type === "VIP" ? "VIP" : "Gratis"}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                        <Badge tone={st.tone}>{st.label}</Badge>
                        <span>{p.subjects} mapel</span>
                        {p.eventDate && <span>· Mulai {p.eventDate}</span>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <CompletenessRing pct={pct} reduce={!!reduce} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="text-base font-semibold tracking-tight">
                Kelengkapan profil
              </h2>
              <p className="text-[13px] text-ink-muted">
                {pct === 100
                  ? "Profil sudah lengkap. Siap mendaftar event."
                  : `${missing.length} data belum lengkap.`}
              </p>
            </div>
          </div>
          {pct < 100 && <ul className="flex flex-col gap-2" aria-label="Daftar kelengkapan profil">
            {completenessKeys.map((k) => {
              const ok = complete.includes(k);
              return (
                <li key={k}>
                  <button
                    type="button"
                    onClick={() => document.getElementById(`profil-${k}`)?.focus()}
                    className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm transition hover:bg-canvas"
                  >
                    <span
                      className={cx(
                        "flex size-6 flex-none items-center justify-center rounded-full",
                        ok ? "bg-success-soft text-success" : "bg-canvas text-ink-muted",
                      )}
                    >
                      <Icon name={ok ? "check" : "info"} size={14} strokeWidth={2.4} />
                    </span>
                    <span className={cx("flex-1", ok ? "text-ink" : "text-ink-muted")}>
                      {fieldLabels[k]}
                      {k === "grade" && jenjang ? ` (${jenjang.gradeLabel.toLowerCase()})` : ""}
                    </span>
                    <span className="sr-only">{ok ? "lengkap" : "belum lengkap"}</span>
                  </button>
                </li>
              );
            })}
          </ul>}
        </Card>
      </aside>

      <Card as="section" className="flex flex-col gap-6 xl:order-1">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Data diri</h2>
          <p className="text-sm text-ink-muted">
            Kolom bertanda <span className="text-danger">*</span> wajib diisi.
          </p>
        </div>

        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
          {!profileExists && (
            <label htmlFor="profil-privacy" className="flex items-start gap-3 rounded-2xl border border-brand-blue/30 bg-brand-blue-tint p-4 text-sm">
              <input
                id="profil-privacy"
                type="checkbox"
                checked={privacyConsent}
                onChange={(e) => setPrivacyConsent(e.target.checked)}
                className="mt-0.5 size-4 flex-none accent-brand-blue"
              />
              <span>
                <b>Profil belum lengkap.</b> Isi data di bawah, lalu centang: saya menyetujui{" "}
                <Link href={LEGAL_PATHS.privacy} target="_blank" className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">
                  kebijakan privasi
                </Link>{" "}
                Aksara Champion untuk penyimpanan data diri ini.
              </span>
            </label>
          )}
          <Field label="Email" hint="Email adalah identitas login dan tidak dapat diubah dari profil.">
            {(id, describedBy) => (
              <div className="relative">
                <input
                  id={id}
                  type="email"
                  value={email}
                  readOnly
                  aria-readonly="true"
                  aria-describedby={describedBy}
                  className={cx(inputClass, "cursor-default pr-11 text-ink-muted")}
                />
                <Icon
                  name="lock"
                  size={18}
                  className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted"
                />
              </div>
            )}
          </Field>

          <Field label="Nama lengkap" required error={errors.fullName} fieldId="profil-fullName"
            hint="Ditulis seperti di sertifikat.">
            {(id, describedBy) => (
              <input
                id={id}
                type="text"
                autoComplete="name"
                value={values.fullName}
                onChange={(e) => update("fullName", e.target.value)}
                onBlur={() => blur("fullName")}
                aria-invalid={!!errors.fullName}
                aria-describedby={describedBy}
                aria-required="true"
                maxLength={PERSON_NAME_MAX}
                className={cx(inputClass, errors.fullName && errorRing)}
              />
            )}
          </Field>

          <Field label="Jenis kelamin" fieldId="profil-gender" hint="Opsional. Hanya digunakan untuk melengkapi profil peserta.">
            {(id, describedBy) => (
              <SelectBox>
                <select
                  id={id}
                  value={values.gender}
                  onChange={(e) => update("gender", e.target.value)}
                  aria-describedby={describedBy}
                  className={cx(inputClass, "appearance-none pr-11")}
                >
                  <option value="">Pilih jenis kelamin</option>
                  <option value="MALE">Laki-laki</option>
                  <option value="FEMALE">Perempuan</option>
                </select>
              </SelectBox>
            )}
          </Field>

          <Field label="Alamat lengkap" required error={errors.address} fieldId="profil-address"
            hint="Jalan, kelurahan, kecamatan, kota/kabupaten, provinsi, kode pos.">
            {(id, describedBy) => (
              <textarea
                id={id}
                rows={3}
                autoComplete="street-address"
                value={values.address}
                onChange={(e) => update("address", e.target.value)}
                onBlur={() => blur("address")}
                aria-invalid={!!errors.address}
                aria-describedby={describedBy}
                aria-required="true"
                maxLength={500}
                className={cx(
                  "min-h-28 w-full resize-y rounded-2xl bg-canvas px-4 py-3 text-sm leading-relaxed text-ink outline-none transition placeholder:text-ink-muted focus:bg-surface focus:ring-2 focus:ring-brand-blue",
                  errors.address && errorRing,
                )}
              />
            )}
          </Field>

          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Nomor WhatsApp" required error={errors.whatsapp} fieldId="profil-whatsapp"
              hint="Contoh: 0812 3456 7890. Disimpan dalam format +62.">
              {(id, describedBy) => (
                <input
                  id={id}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={values.whatsapp}
                  onChange={(e) => update("whatsapp", e.target.value)}
                  onBlur={() => blur("whatsapp")}
                  aria-invalid={!!errors.whatsapp}
                  aria-describedby={describedBy}
                  aria-required="true"
                  className={cx(inputClass, "tabular", errors.whatsapp && errorRing)}
                />
              )}
            </Field>

            <Field label="Asal sekolah/kampus" required error={errors.school} fieldId="profil-school">
              {(id, describedBy) => (
                <input
                  id={id}
                  type="text"
                  autoComplete="organization"
                  value={values.school}
                  onChange={(e) => update("school", e.target.value)}
                  onBlur={() => blur("school")}
                  aria-invalid={!!errors.school}
                  aria-describedby={describedBy}
                  aria-required="true"
                  maxLength={SCHOOL_MAX}
                  className={cx(inputClass, errors.school && errorRing)}
                />
              )}
            </Field>

            <Field label="Jenjang" required error={errors.jenjang} fieldId="profil-jenjang">
              {(id, describedBy) => (
                <SelectBox>
                  <select
                    id={id}
                    value={values.jenjang}
                    disabled={!!lockedUntil}
                    onChange={(e) => update("jenjang", e.target.value as JenjangId | "")}
                    onBlur={() => blur("jenjang")}
                    aria-invalid={!!errors.jenjang}
                    aria-describedby={describedBy}
                    aria-required="true"
                    className={cx(inputClass, "appearance-none pr-11", errors.jenjang && errorRing)}
                  >
                    <option value="">Pilih jenjang</option>
                    {jenjangOptions.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.label}
                      </option>
                    ))}
                  </select>
                </SelectBox>
              )}
            </Field>

            <Field
              label={jenjang?.gradeLabel ?? "Kelas"}
              fieldId="profil-grade"
              hint={jenjang ? "Opsional, tetapi membantu panitia." : "Pilih jenjang terlebih dahulu."}
            >
              {(id, describedBy) => (
                <SelectBox>
                  <select
                    id={id}
                    value={values.grade}
                    disabled={!jenjang || !!lockedUntil}
                    onChange={(e) => update("grade", e.target.value)}
                    aria-describedby={describedBy}
                    className={cx(inputClass, "appearance-none pr-11 disabled:cursor-not-allowed disabled:opacity-60")}
                  >
                    <option value="">
                      {jenjang ? `Pilih ${jenjang.gradeLabel.toLowerCase()}` : "—"}
                    </option>
                    {jenjang?.grades.map((g) => (
                      <option key={g} value={g}>
                        {jenjang.gradeLabel} {g}
                      </option>
                    ))}
                  </select>
                </SelectBox>
              )}
            </Field>
          </div>

          {lockedUntil && (
            <Note>
              Jenjang dan kelas baru saja diubah. Perubahan berikutnya dapat dilakukan mulai{" "}
              {new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(lockedUntil))}.
            </Note>
          )}
          {serverError && (
            <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
              {serverError}
            </p>
          )}

          {values.jenjang !== saved.jenjang && saved.jenjang !== "" && (
            <Note>
              Mengubah jenjang hanya berlaku untuk pendaftaran berikutnya. Pendaftaran yang
              sudah ada tetap memakai jenjang dan sekolah saat kamu mendaftar.
            </Note>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-line-soft pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div aria-live="polite" role="status" className="min-h-6 text-sm">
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
                    Profil berhasil disimpan.
                  </motion.p>
                )}
                {status === "error" && errorCount > 0 && (
                  <motion.p
                    key="error"
                    initial={reduce ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0 }}
                    className="flex items-center gap-2 font-semibold text-danger"
                  >
                    <Icon name="warning" size={18} />
                    Periksa {errorCount} kolom yang belum sesuai.
                  </motion.p>
                )}
                {status === "saving" && (
                  <motion.p key="saving" className="text-ink-muted">
                    Menyimpan perubahan…
                  </motion.p>
                )}
                {status === "idle" && dirty && (
                  <motion.p key="dirty" className="text-ink-muted">
                    Ada perubahan yang belum disimpan.
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button
                variant="ghost"
                onClick={reset}
                disabled={!dirty || status === "saving"}
                className="rounded-full"
              >
                Batalkan perubahan
              </Button>
              <Button
                type="submit"
                variant="navy"
                disabled={status === "saving"}
                aria-busy={status === "saving"}
                className="min-w-32 rounded-full"
              >
                {status === "saving" ? (
                  <>
                    <Spinner />
                    Menyimpan…
                  </>
                ) : (
                  "Simpan"
                )}
              </Button>
            </div>
          </div>
        </form>
      </Card>
    </div>
  );
}

/* ---------- Bagian kecil ---------- */

const inputClass =
  "h-12 w-full rounded-2xl bg-canvas px-4 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:bg-surface focus:ring-2 focus:ring-brand-blue";
const errorRing = "bg-danger-soft/60 ring-2 ring-danger focus:ring-danger";

function Field({
  label,
  required,
  hint,
  error,
  fieldId,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  fieldId?: string;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const auto = useId();
  const id = fieldId ?? auto;
  const hintId = `${id}-hint`;
  const errId = `${id}-error`;
  const describedBy =
    (error ? errId : hint ? hintId : "") || undefined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-semibold text-ink-muted">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            {" "}*
          </span>
        )}
      </label>
      {children(id, describedBy)}
      {error && (
        <p id={errId} className="flex items-start gap-1.5 text-[13px] text-danger">
          <Icon name="warning" size={15} className="mt-0.5 flex-none" />
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="text-[13px] text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function SelectBox({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <Icon
        name="chevronRight"
        size={18}
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 rotate-90 text-ink-muted"
      />
    </div>
  );
}

function CompletenessRing({ pct, reduce }: { pct: number; reduce: boolean }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div
      role="progressbar"
      aria-label="Kelengkapan profil"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="relative size-16 flex-none"
    >
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-brand-mist" />
        <motion.circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 20 }}
          className={pct === 100 ? "stroke-success" : "stroke-brand-blue"}
        />
      </svg>
      <span className="tabular absolute inset-0 flex items-center justify-center text-sm font-semibold">
        {pct}%
      </span>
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

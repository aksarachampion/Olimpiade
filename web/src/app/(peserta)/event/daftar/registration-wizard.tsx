"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { Badge, Button, ButtonLink, Card, cx } from "@/components/ui/primitives";
import {
  TWIBBON_URL,
  freeRequirements,
  formatRupiah,
} from "@/lib/sample/event";
import { Steps, type Step } from "../steps";
import { Mascot } from "@/components/brand/mascot";
import { VIP_CARD_AVAILABLE, VipCard } from "@/components/vip-card";
import { freeTotal, vipPriceBreakdown } from "@/lib/pricing";
import { hasValidSubjectCount, retainSelectedSubjects } from "@/lib/registration-flow";
import { PaymentLogo, StaticQrisImage } from "@/components/payments/static-qris";
import { FilePicker, compressImage } from "@/components/ui/file-picker";
import { readJson } from "@/lib/read-json";
import {
  clearWizardDraft,
  isInternalTwibbonUrl,
  loadDraftFiles,
  loadWizardDraft,
  saveDraftFiles,
  saveWizardDraft,
  twibbonReturnHref,
} from "@/lib/wizard-draft";

type WizardStep = 1 | 2 | 3 | 4;
type RegType = "FREE" | "VIP";
type LocalProof = { file: File; previewUrl: string };
type FreeConfig = {
  competition: { id: string; name: string; groupLink?: string | null };
  educationLevel: string;
  freeEnabled: boolean;
  vipEnabled: boolean;
  maxSubjectsFree: number;
  maxSubjectsVip: number;
  pricing: { vipPrice: string; vipIncludedSubjects: number; vipExtraSubjectPrice: string };
  kisi: { quota: number; vipCount: number; freeCount: number; granted: number };
  requirements: Array<{ id: string; title: string; description: string | null; minFiles: number; sortOrder: number; actionUrl: string | null; actionLabel: string | null; inputType: "FILE_UPLOAD" }>;
  subjects: Array<{ id: string; name: string }>;
  /** Try Out: semua subtes otomatis diikuti, ditambah 4 kampus & jurusan impian. */
  tryout?: boolean;
  existingRegistration: null | {
    id: string;
    status: string;
    registrationType: "FREE" | "VIP";
    priceAmount: string;
    referral?: { code: string; discountAmount: string } | null;
    submissions: Array<{ freeRequirementId: string; status: string; reviewNote: string | null; valueText: string | null }>;
    subjects: Array<{ competitionSubjectId: string; competitionSubject: { subject: { name: string } } }>;
    subjectNames?: string[];
    payment: VipPayment | null;
  };
};
type VipPayment = { id: string; qrPayload: string; amount: string; status: string; expiresAt: string; hasProof?: boolean; hasUploadedProof?: boolean };
/** Tagihan beserta jalur pemiliknya, supaya tagihan VIP lama tidak tampil di form Gratis (dan sebaliknya). */
type OwnedPayment = VipPayment & { kind: RegType };
type ExistingRegistration = NonNullable<FreeConfig["existingRegistration"]>;
/** Status yang boleh pindah jalur (VIP ↔ Gratis); harus sama dengan registrations/service.ts → register(). */
const SWITCHABLE_STATUSES = ["AWAITING_PAYMENT", "PENDING_REVIEW", "REJECTED"];
/** Bisa pindah jalur bila belum ada pembayaran lunas/diperiksa. Keputusan final tetap di server. */
const canSwitchRegistration = (existing: ExistingRegistration | null | undefined) =>
  Boolean(existing && SWITCHABLE_STATUSES.includes(existing.status)
    && existing.payment?.status !== "PAID" && existing.payment?.status !== "PENDING_VERIFICATION");
/** Apakah form jalur `kind` boleh diisi untuk pendaftaran yang sudah ada. */
const editableFor = (kind: RegType, existing: ExistingRegistration | null | undefined) => {
  if (!existing) return true;
  if (existing.registrationType !== kind) return canSwitchRegistration(existing);
  return kind === "FREE" ? existing.status === "REJECTED" : existing.status === "AWAITING_PAYMENT";
};
/** Format dan ukuran bukti pembayaran; harus sama dengan validasi backend. */
const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PROOF_MAX_BYTES = 4 * 1024 * 1024;
/** Batas berkas mentah sebelum dikompres di browser; hasil kompres tetap wajib ≤ 4 MB. */
const RAW_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
/** Mapel yang termasuk gratis pada jalur Gratis (sama dengan server: freeTotal(n, 5, …)). */
const FREE_INCLUDED_SUBJECTS = 5;
/** Pesan error dari body API (bentuk { error: { message } } atau { error: "…" }). */
const apiError = (body: { error?: unknown }, fallback: string) => {
  const error = body.error as { message?: string } | string | undefined;
  return (typeof error === "string" ? error : error?.message) || fallback;
};


/**
 * Wizard pendaftaran (tampilan saja, data contoh):
 * 1 jenis (Gratis/VIP) → 2 pilih mapel → 3 ringkasan, syarat, atau QRIS → 4 selesai.
 */
export function RegistrationWizard({
  competitionId,
  initialType = "VIP",
  twibbonUrl = "",
  resume = false,
  typeChosen = false,
}: {
  competitionId: string;
  initialType?: RegType;
  /** Tautan twibbon dari pengaturan admin; kosong → halaman pembuat twibbon bawaan. */
  twibbonUrl?: string;
  /** `lanjut=1`: peserta kembali dari halaman twibbon; pulihkan draf walau jenisnya berbeda dari URL. */
  resume?: boolean;
  /** Jenis (Gratis/VIP) sudah dipilih di halaman Pilih Event: lewati langkah 1. */
  typeChosen?: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>(typeChosen ? 2 : 1);
  const [pickedState, setPicked] = useState<string[]>([]);
  const [type, setType] = useState<RegType>(initialType);
  const [referralInput, setReferralInput] = useState("");
  const [appliedReferralCode, setAppliedReferralCode] = useState("");
  const [typedReferralDiscount, setReferralDiscount] = useState(0);
  const [referralBusy, setReferralBusy] = useState(false);
  const [referralMessage, setReferralMessage] = useState("");
  const [referralError, setReferralError] = useState("");
  const [freeConfig, setFreeConfig] = useState<FreeConfig | null>(null);
  const twibbonHref = freeConfig?.requirements.find((requirement) => requirement.sortOrder === 2)?.actionUrl || twibbonUrl || TWIBBON_URL;
  const [freeConfigError, setFreeConfigError] = useState("");
  const [proofs, setProofs] = useState<Record<string, LocalProof[]>>({});
  const [textValues, setTextValues] = useState<Record<string, string>>({});
  const isTryout = Boolean(freeConfig?.tryout);
  const picked = isTryout ? freeConfig!.subjects.map((subject) => subject.name) : pickedState;
  // Kampus & jurusan impian disimpan di textValues supaya ikut draf formulir.
  const targets = [0, 1, 2, 3].map((i) => ({ university: textValues[`tryout.${i}.university`] ?? "", major: textValues[`tryout.${i}.major`] ?? "" }));
  const targetsComplete = targets.every((t) => t.university.trim().length >= 2 && t.major.trim().length >= 2);
  const [submittingFree, setSubmittingFree] = useState(false);
  const [agreeFreeTerms, setAgreeFreeTerms] = useState(false);
  const [freeSubmissionError, setFreeSubmissionError] = useState("");
  const [freeRegistrationId, setFreeRegistrationId] = useState("");
  const [freeRegistrationAmount, setFreeRegistrationAmount] = useState<number | null>(null);
  const [freeSubmitted, setFreeSubmitted] = useState(false);
  const [vipRegistrationId, setVipRegistrationId] = useState("");
  const [paymentState, setPaymentState] = useState<OwnedPayment | null>(null);
  // Hanya tagihan milik jalur yang sedang dipilih yang dipakai/ditampilkan.
  const vipPayment: OwnedPayment | null = paymentState?.kind === type ? paymentState : null;
  const [draftReady, setDraftReady] = useState(false);
  const [restoredNotice, setRestoredNotice] = useState(false);
  const [vipProof, setVipProof] = useState<File | null>(null);
  const [, setVipProofUploaded] = useState(false);
  const [vipNotice, setVipNotice] = useState("");
  const [vipBusy, setVipBusy] = useState(false);
  const [vipError, setVipError] = useState("");
  const MAX_FREE = freeConfig?.maxSubjectsFree ?? 0;
  const MAX = freeConfig?.maxSubjectsVip ?? 0;
  const PRICING = {
    vipPrice: Number(freeConfig?.pricing.vipPrice ?? 0),
    vipIncludedSubjects: freeConfig?.pricing.vipIncludedSubjects ?? 0,
    vipExtraSubjectPrice: Number(freeConfig?.pricing.vipExtraSubjectPrice ?? 0),
  };
  const priceNote = freeConfig
    ? `${formatRupiah(PRICING.vipPrice)} sudah dapat ${PRICING.vipIncludedSubjects} mapel, +${formatRupiah(PRICING.vipExtraSubjectPrice)} tiap tambah 1 mapel`
    : "Harga tampil setelah event aktif tersedia.";
  const levelLabel = freeConfig?.educationLevel ?? "memuat profil";
  const packageAvailable = Boolean(freeConfig?.freeEnabled || freeConfig?.vipEnabled);
  const requirements = type === "FREE" ? (freeConfig?.requirements ?? []) : [];
  const reqDone = (r: { id: string; minFiles: number }) => (proofs[r.id]?.length ?? 0) >= r.minFiles;
  const existing = freeConfig?.existingRegistration ?? null;
  // Tagihan VIP yang sudah dibuat memakai harga server, jadi diskonnya mengikuti data pendaftaran, bukan isian form.
  const invoicedVip = existing?.registrationType === "VIP" && existing.status === "AWAITING_PAYMENT" ? existing : null;
  const referralDiscount = invoicedVip ? Number(invoicedVip.referral?.discountAmount ?? 0) : typedReferralDiscount;
  const existingSubmissions = new Map(existing?.registrationType === "FREE" ? existing.submissions.map((submission) => [submission.freeRequirementId, submission]) : []);
  const isResubmission = existing?.registrationType === "FREE" && existing.status === "REJECTED";
  // Pindah jalur: pendaftaran lama berjenis lain dan belum ada uang masuk/diperiksa → form diisi seperti baru.
  const switchingTrack = Boolean(existing && existing.registrationType !== type && canSwitchRegistration(existing));
  const blockedOtherTrack = Boolean(existing && existing.registrationType !== type && !canSwitchRegistration(existing));
  const freshFree = type === "FREE" && (!existing || switchingTrack);
  const freeEditable = freshFree || isResubmission;
  // Pendaftaran Gratis yang sudah terkirim/aktif: tampilkan status, bukan form kosong.
  const freeLocked = type === "FREE" && existing?.registrationType === "FREE" && existing.status !== "REJECTED";
  const twibbonRequirementId = freeConfig?.requirements.find((requirement) => requirement.sortOrder === 2)?.id;
  const twibbonInternal = isInternalTwibbonUrl(twibbonHref);
  const twibbonLink = twibbonInternal ? twibbonReturnHref(competitionId, twibbonRequirementId) : twibbonHref;
  const allReqDone = requirements.length === 5 && requirements.every((requirement) => {
    const submitted = existingSubmissions.get(requirement.id);
    const evidenceReady = isResubmission
      ? submitted?.status !== "REJECTED" || reqDone(requirement)
      : freshFree && reqDone(requirement);
    const usernameReady = requirement.sortOrder !== 1 || Boolean((textValues[requirement.id] ?? submitted?.valueText ?? "").trim());
    return evidenceReady && usernameReady;
  });
  const addProofs = (id: string, files: FileList | null, max: number) => {
    if (!files?.length) return;
    const selected = Array.from(files);
    // Gambar besar diperkecil otomatis sebelum diunggah, jadi batas di sini hanya untuk berkas mentah.
    const invalid = selected.find((file) => !PROOF_TYPES.includes(file.type) || file.size < 1 || file.size > RAW_IMAGE_MAX_BYTES);
    if (invalid) {
      setFreeSubmissionError("Pilih gambar JPG, PNG, atau WebP (maks. 20 MB; gambar besar diperkecil otomatis).");
      return;
    }
    setFreeSubmissionError("");
    const remaining = Math.max(0, max - (proofs[id]?.length ?? 0));
    const previews = selected.slice(0, remaining).map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));
    const next = [...(proofs[id] ?? []), ...previews].slice(0, max);
    setProofs((p) => ({ ...p, [id]: next }));
    // Simpan juga di IndexedDB agar bukti tidak hilang saat peserta keluar sebentar (mis. membuat twibbon).
    void saveDraftFiles(competitionId, id, next.map((proof) => proof.file));
  };
  const removeProof = (id: string, i: number) => {
    const kept = proofs[id] ?? [];
    const removed = kept[i];
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    const next = kept.filter((_, index) => index !== i);
    setProofs((current) => ({ ...current, [id]: next }));
    void saveDraftFiles(competitionId, id, next.map((proof) => proof.file));
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/registrations/free-config?eventId=${encodeURIComponent(competitionId)}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await readJson<{ config?: FreeConfig | null; error?: unknown }>(response);
        if (!response.ok) throw new Error(apiError(body, "Konfigurasi event pendaftaran gagal dimuat."));
        return { config: body.config ?? null, error: typeof body.error === "string" ? body.error : undefined };
      })
      .then((body) => {
        if (!active) return;
        setFreeConfig(body.config);
        const config = body.config;
        const existingSubjectNames = config?.existingRegistration?.subjectNames
          ?? config?.existingRegistration?.subjects
            .flatMap((subject) => subject.competitionSubject?.subject?.name ? [subject.competitionSubject.subject.name] : []);
        if (existingSubjectNames?.length) setPicked(existingSubjectNames);
        const current = config?.existingRegistration;
        if (current?.payment) {
          setPaymentState({ ...current.payment, kind: current.registrationType });
          setVipProofUploaded(current.payment.hasUploadedProof ?? false);
        }
        if (current?.registrationType === "FREE") {
          setFreeRegistrationId(current.id);
          setFreeRegistrationAmount(Number(current.priceAmount));
          setFreeSubmitted(current.status === "PENDING_REVIEW");
          // Tetap di VIP hanya bila peserta sengaja memilih VIP dan pendaftaran Gratis masih bisa diganti.
          if (!(initialType === "VIP" && canSwitchRegistration(current))) {
            setType("FREE");
            if (current.status !== "REJECTED") setStep(3);
          }
        }
        if (current?.registrationType === "VIP" && current.status === "AWAITING_PAYMENT") setVipRegistrationId(current.id);
        setFreeConfigError(body.error ?? (body.config ? "" : "Belum ada event aktif yang bisa dipilih."));

        // Pulihkan draf (isian + bukti) bila peserta sempat keluar, mis. untuk membuat twibbon.
        const draft = loadWizardDraft(competitionId);
        if (config && draft && !editableFor(draft.type, current)) {
          void clearWizardDraft(competitionId);
        } else if (config && draft && (resume || draft.type === initialType)) {
          const limitFor = draft.type === "FREE" ? config.maxSubjectsFree : config.maxSubjectsVip;
          const restoredPicked = retainSelectedSubjects(draft.picked, config.subjects.map((subject) => subject.name)).slice(0, limitFor);
          setType(draft.type);
          if (restoredPicked.length) setPicked(restoredPicked);
          setTextValues(draft.textValues);
          setAgreeFreeTerms(draft.agreeFreeTerms);
          const restoredStep = draft.step === 3 && !hasValidSubjectCount(restoredPicked, limitFor) ? 2 : draft.step;
          setStep(typeChosen && restoredStep === 1 ? 2 : restoredStep);
          setRestoredNotice(draft.step > 1);
        }
        const restoreFiles = config && config.requirements.length > 0 && editableFor("FREE", current)
          && (draft ? draft.type === "FREE" && (resume || draft.type === initialType) : resume);
        if (restoreFiles) {
          void loadDraftFiles(competitionId).then((stored) => {
            if (!active) return;
            const restored: Record<string, LocalProof[]> = {};
            for (const requirement of config.requirements) {
              const files = stored[requirement.id]?.slice(0, requirement.minFiles);
              if (files?.length) restored[requirement.id] = files.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));
            }
            if (Object.keys(restored).length) {
              setProofs((existingProofs) => ({ ...existingProofs, ...restored }));
              setRestoredNotice(true);
            }
          });
        }
        setDraftReady(true);
      })
      .catch((error: unknown) => {
        if (active) setFreeConfigError(error instanceof Error ? error.message : "Konfigurasi event pendaftaran gagal dimuat.");
      });
    return () => { active = false; };
  }, [competitionId, initialType, resume, typeChosen]);

  // Simpan draf setiap ada perubahan (setelah draf lama selesai dipulihkan).
  useEffect(() => {
    if (!draftReady) return;
    if (step === 4 || freeSubmitted) {
      void clearWizardDraft(competitionId);
      return;
    }
    if (step === 1 && picked.length === 0) return;
    saveWizardDraft(competitionId, { type, step, picked, textValues, agreeFreeTerms });
  }, [draftReady, competitionId, type, step, picked, textValues, agreeFreeTerms, freeSubmitted]);
  /** Simpan draf tepat sebelum pindah ke halaman twibbon (tab yang sama). */
  const saveDraftNow = () => {
    if (step !== 4 && !freeSubmitted) saveWizardDraft(competitionId, { type, step, picked, textValues, agreeFreeTerms });
  };

  const paymentId = vipPayment?.id;
  useEffect(() => {
    if (!paymentId || step === 4) return;
    const poll = async () => {
      try {
        const response = await fetch("/api/payments", { cache: "no-store" });
        const body = await readJson<{ payments?: Array<{ id: string; status?: string }> }>(response);
        if (!response.ok) return;
        const current = body.payments?.find((item) => item.id === paymentId);
        const status = current?.status;
        if (status) {
          setPaymentState((p) => p && p.id === paymentId ? { ...p, status } : p);
          if (status === "PAID" && type === "VIP") {
            setStep(4);
            const configResponse = await fetch(`/api/registrations/free-config?eventId=${encodeURIComponent(competitionId)}`, { cache: "no-store" });
            const configBody = await readJson<{ config?: FreeConfig | null; error?: unknown }>(configResponse);
            if (!configResponse.ok || !configBody.config) throw new Error(apiError(configBody, "Tautan grup event gagal dimuat."));
            setFreeConfig(configBody.config);
          }
          if (status === "REJECTED") setVipProofUploaded(false);
        }
      } catch (cause) {
        setFreeConfigError(cause instanceof Error ? cause.message : "Status pendaftaran gagal diperbarui.");
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 5000);
    return () => window.clearInterval(timer);
  }, [competitionId, paymentId, step, type]);

  const submitFreeRegistration = async () => {
    if (!freeConfig || !freeConfig.freeEnabled || !freeEditable || !allReqDone || !agreeFreeTerms || submittingFree) return;
    setSubmittingFree(true);
    setFreeSubmissionError("");
    try {
      const requirementsToSubmit = isResubmission
        ? freeConfig.requirements.filter((requirement) => existingSubmissions.get(requirement.id)?.status === "REJECTED")
        : freeConfig.requirements;
      const requirementsPayload = [];
      for (const requirement of requirementsToSubmit) {
        const fileKeys: string[] = [];
        for (const proof of proofs[requirement.id] ?? []) {
          const form = new FormData();
          form.set("competitionId", freeConfig.competition.id);
          form.set("freeRequirementId", requirement.id);
          // Foto kamera HP sering > 1,5 MB: perkecil dulu (maks. 1800 px, JPEG) agar tidak ditolak server.
          const file = await compressImage(proof.file);
          if (file.size > PROOF_MAX_BYTES) throw new Error(`${proof.file.name} masih lebih dari 4 MB setelah diperkecil. Pilih gambar lain.`);
          form.set("file", file);
          const uploaded = await fetch("/api/evidence-uploads", { method: "POST", body: form });
          const uploadBody = await readJson<{ fileKey?: string }>(uploaded);
          if (!uploaded.ok || !uploadBody.fileKey) throw new Error(apiError(uploadBody, "Salah satu bukti gagal diunggah."));
          fileKeys.push(uploadBody.fileKey);
        }
        requirementsPayload.push({
          freeRequirementId: requirement.id,
          fileKeys,
          ...(requirement.sortOrder === 1
            ? { valueText: (textValues[requirement.id] ?? existingSubmissions.get(requirement.id)?.valueText ?? "").trim() }
            : {}),
        });
      }

      const retry = isResubmission && freeConfig.existingRegistration;
      const subjectIds = freeConfig.subjects.filter((subject) => picked.includes(subject.name)).map((subject) => subject.id);
      if (!retry && !subjectIds.length) throw new Error("Pilih mata pelajaran yang tersedia untuk jenjang pada profilmu.");
      const response = await fetch(retry ? `/api/registrations/${retry.id}/evidences` : "/api/registrations", {
        method: retry ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(retry ? requirementsPayload : {
          competitionId: freeConfig.competition.id,
          registrationType: "FREE",
          competitionSubjectIds: subjectIds,
          agreeTerms: true,
          requirements: requirementsPayload,
          ...(isTryout ? { tryoutTargets: targets } : {}),
        }),
      });
      const body = await readJson<{ registration?: { id: string; priceAmount?: string | number } }>(response);
      if (!response.ok || !body.registration) throw new Error(apiError(body, "Pendaftaran Gratis gagal dikirim."));
      const registrationId = body.registration.id;
      setFreeRegistrationId(registrationId);
      Object.values(proofs).flat().forEach((proof) => URL.revokeObjectURL(proof.previewUrl));
      setProofs({});
      const amount = Number(body.registration.priceAmount ?? freeAmount);
      setFreeRegistrationAmount(amount);
      setFreeSubmitted(true);
      void clearWizardDraft(competitionId);
      // Server memakai ulang pendaftaran lama saat pindah dari VIP; tagihan VIP lama sudah ditutup.
      if (switchingTrack) {
        setPaymentState(null);
        setVipRegistrationId("");
      }
      setFreeConfig((config) => config && {
        ...config,
        existingRegistration: {
          id: registrationId,
          status: "PENDING_REVIEW",
          registrationType: "FREE",
          priceAmount: String(amount),
          submissions: [],
          subjects: [],
          subjectNames: picked,
          payment: null,
        },
      });
      if (amount > 0) {
        setStep(3);
        // Mapel ke-6 dst. berbayar: buat tagihan QRIS sekarang; bila bukti bayar sudah dipilih, langsung kirim.
        const payment = await createPaymentForRegistration(registrationId, "FREE").catch(() => null);
        if (payment && vipProof) await uploadAndSubmitProof(payment);
      } else setStep(4);
    } catch (error) {
      setFreeSubmissionError(error instanceof Error ? error.message : "Bukti gagal dikirim. Coba lagi.");
    } finally {
      setSubmittingFree(false);
    }
  };

  const createPaymentForRegistration = async (registrationId: string, kind: RegType = type) => {
    setVipBusy(true);
    setVipError("");
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId, idempotencyKey: crypto.randomUUID() }),
      });
      const body = await readJson<{ payment?: VipPayment }>(response);
      if (!response.ok || !body.payment) throw new Error(apiError(body, "Tagihan QRIS gagal dibuat."));
      const payment = body.payment;
      setPaymentState({ ...payment, registrationId, kind } as OwnedPayment);
      setVipProofUploaded(payment.status !== "REJECTED" && Boolean(payment.hasUploadedProof));
      return payment;
    } catch (cause) {
      setVipError(cause instanceof Error ? cause.message : "Tagihan VIP gagal dibuat.");
      throw cause;
    } finally {
      setVipBusy(false);
    }
  };

  /**
   * Tagihan QRIS dibuat otomatis saat peserta mengunggah bukti pertama kali,
   * sehingga peserta tidak perlu menunggu langkah terpisah. Pendaftaran VIP dibuat
   * bila belum ada; biaya mapel tambahan Gratis memakai pendaftaran yang sudah ada.
   */
  const ensureVipPayment = async (): Promise<VipPayment | null> => {
    if (vipPayment) return vipPayment;
    try {
      if (type === "FREE" && freeRegistrationId) return await createPaymentForRegistration(freeRegistrationId, "FREE");
      if (!freeConfig || !freeConfig.vipEnabled || !editableFor("VIP", existing) || !picked.length) {
        setVipError("Pilih paket dan mapel terlebih dahulu sebelum mengunggah bukti.");
        return null;
      }
      let registrationId = vipRegistrationId;
      if (!registrationId) {
        const subjectIds = freeConfig.subjects.filter((subject) => picked.includes(subject.name)).map((subject) => subject.id);
        const response = await fetch("/api/registrations", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ competitionId: freeConfig.competition.id, registrationType: "VIP", competitionSubjectIds: subjectIds, agreeTerms: true, requirements: [], ...(isTryout ? { tryoutTargets: targets } : {}), ...(appliedReferralCode ? { referralCode: appliedReferralCode } : {}) }),
        });
        const body = await readJson<{ registration?: { id: string } }>(response);
        if (!response.ok || !body.registration) throw new Error(apiError(body, "Pendaftaran VIP gagal dibuat."));
        registrationId = body.registration.id;
        setVipRegistrationId(registrationId);
        // Pendaftaran Gratis lama (bila ada) kini sudah diganti menjadi VIP oleh server.
        const vipId = registrationId;
        setFreeConfig((config) => config && {
          ...config,
          existingRegistration: { id: vipId, status: "AWAITING_PAYMENT", registrationType: "VIP", priceAmount: "0", referral: appliedReferralCode ? { code: appliedReferralCode, discountAmount: String(referralDiscount) } : null, submissions: [], subjects: [], subjectNames: picked, payment: null },
        });
        setFreeRegistrationId("");
        setFreeRegistrationAmount(null);
        setFreeSubmitted(false);
      }
      return await createPaymentForRegistration(registrationId, "VIP");
    } catch (cause) {
      setVipError(cause instanceof Error ? cause.message : "Tagihan QRIS gagal dibuat.");
      return null;
    }
  };

  /** Validasi berkas di sisi klien (tipe dan ukuran); validasi final tetap di backend. */
  const pickVipProof = (file: File | null | undefined) => {
    setVipNotice("");
    setVipProofUploaded(false);
    if (!file) {
      setVipProof(null);
      setVipError("");
      return;
    }
    if (!PROOF_TYPES.includes(file.type) || file.size < 1 || file.size > PROOF_MAX_BYTES) {
      setVipProof(null);
      setVipError("Pilih gambar JPG, PNG, atau WebP dengan ukuran maksimal 4 MB (gambar besar diperkecil otomatis).");
      return;
    }
    setVipError("");
    setVipProof(file);
  };

  /** Unggah bukti lalu submit dalam satu klik. Tagihan dibuat otomatis bila belum ada. */
  const sendVipProof = async () => {
    if (!vipProof || vipBusy) return;
    const payment = await ensureVipPayment();
    if (!payment) return;
    await uploadAndSubmitProof(payment);
  };

  async function uploadAndSubmitProof(payment: VipPayment) {
    if (!vipProof) return;
    setVipBusy(true);
    setVipError("");
    setVipNotice("");
    try {
      const upload = new FormData();
      upload.set("intent", "UPLOAD");
      upload.set("idempotencyKey", crypto.randomUUID());
      upload.set("file", vipProof);
      const uploaded = await fetch(`/api/payments/${payment.id}/proof`, { method: "POST", body: upload });
      const uploadBody = await readJson(uploaded);
      if (!uploaded.ok) throw new Error(apiError(uploadBody, "Bukti pembayaran gagal diunggah."));
      setVipProofUploaded(true);

      const submit = new FormData();
      submit.set("intent", "SUBMIT");
      const submitted = await fetch(`/api/payments/${payment.id}/proof`, { method: "POST", body: submit });
      const submitBody = await readJson<{ status?: string }>(submitted);
      if (!submitted.ok) throw new Error(apiError(submitBody, "Submit bukti pembayaran gagal."));
      setPaymentState({ ...payment, kind: (payment as Partial<OwnedPayment>).kind ?? type, status: submitBody.status ?? "PENDING_VERIFICATION", hasUploadedProof: true });
      setVipProof(null);
      setVipNotice("Bukti pembayaran berhasil dikirim dan sedang menunggu konfirmasi admin. Ini belum berarti pembayaran lunas.");
    } catch (cause) {
      setVipError(cause instanceof Error ? cause.message : "Bukti pembayaran gagal dikirim.");
    } finally {
      setVipBusy(false);
    }
  }

  /** Pemilih bukti bayar bergaya; gambar besar diperkecil otomatis sebelum diunggah. */
  const proofPicker = (
    <FilePicker
      label="Bukti pembayaran"
      hint="JPG, PNG, atau WebP · maks. 4 MB (gambar besar diperkecil otomatis)"
      file={vipProof ?? undefined}
      onChange={pickVipProof}
      compress
      disabled={vipBusy}
      buttonLabel="Pilih file bukti bayar"
      status={vipProof ? "valid" : undefined}
    />
  );

  /** Bagian unggah bukti yang dipakai di jalur VIP dan biaya tambahan Gratis. */
  const vipProofSection = (
    <div className="flex w-full flex-col gap-3">
      {vipNotice && <p role="status" className="rounded-xl border border-success/40 bg-surface p-3 text-sm font-semibold text-success">{vipNotice}</p>}
      {vipPayment?.status !== "PAID" && vipPayment?.status !== "PENDING_VERIFICATION" && (
        <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
          {proofPicker}
          <Button variant="blue" disabled={!vipProof || vipBusy} className="min-h-12 self-start px-[22px] text-[15px]" onClick={() => void sendVipProof()}>
            {vipBusy ? "Mengirim bukti…" : "Kirim Bukti Pembayaran"}
          </Button>
        </div>
      )}
    </div>
  );
  const headingRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);

  // Pindahkan fokus ke awal panel saat langkah berganti (pembaca layar & HP).
  // Dibandingkan dengan langkah sebelumnya (bukan flag render pertama) agar aman di StrictMode.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    headingRef.current?.focus();
    headingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // Batas mapel mengikuti jalur: Gratis 5 (tanpa biaya), VIP hingga 10 (+Rp10.000/mapel di atas 5).
  const isFree = type === "FREE";
  const limit = isFree ? MAX_FREE : MAX;
  const full = picked.length >= limit;
  const toggle = (name: string) =>
    setPicked((p) =>
      p.includes(name) ? p.filter((x) => x !== name) : p.length >= limit ? p : [...p, name],
    );

  const stepState = (n: number): Step["state"] =>
    step > n ? "done" : step === n ? "current" : "next";
  const steps: Step[] = [
    { label: "Jenis pendaftaran", state: stepState(1) },
    { label: "Pilih mapel", state: stepState(2) },
    { label: type === "VIP" ? "Pembayaran" : picked.length > FREE_INCLUDED_SUBJECTS ? "Syarat & pembayaran" : "Syarat gratis", state: stepState(3) },
  ];

  // Total VIP mengikuti jumlah mapel; nominal final tetap dihitung ulang di server.
  const vip = vipPriceBreakdown(picked.length, PRICING);
  // Gratis selalu bisa dipilih; bila mapel > batas Gratis, peserta diminta mengurangi dulu.
  const freeAllowed = picked.length <= MAX_FREE;
  const effType: RegType = type;
  const freeTooMany = effType === "FREE" && !freeAllowed;
  const availableSubjects = freeConfig?.subjects.map((subject) => subject.name) ?? [];
  // Jumlah mapel gratis HARUS sama dengan server (registrations/service.ts → freeTotal(n, 5, …)).
  // Bukan maxSubjectsFree: itu batas jumlah mapel, mapel ke-6 dst. tetap berbayar.
  const freeAmount = isTryout ? 0 : freeTotal(picked.length, Math.min(FREE_INCLUDED_SUBJECTS, MAX_FREE), PRICING.vipExtraSubjectPrice);
  // Biaya yang ditagihkan: angka server bila pendaftaran sudah dibuat, selain itu perkiraan klien.
  const freeExtraFee = freeRegistrationAmount ?? freeAmount;
  const freeExtraCount = isTryout ? 0 : Math.max(0, picked.length - FREE_INCLUDED_SUBJECTS);
  // The VIP base price applies only after at least one subject is selected.
  // Keep the summary from implying a payable amount for an empty selection.
  const total = picked.length === 0
    ? null
    : effType === "VIP" ? Math.max(0, vip.total - referralDiscount) : freeRegistrationAmount ?? freeAmount;

  const applyReferral = async () => {
    const code = referralInput.trim().toUpperCase();
    if (!code || referralBusy) return;
    setReferralBusy(true);
    setReferralError("");
    setReferralMessage("");
    try {
      const response = await fetch("/api/affiliate/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionId, code }),
      });
      const body = await readJson<{ valid?: boolean; discountAmount?: string; error?: unknown }>(response);
      if (!response.ok || !body.valid) throw new Error(apiError(body, "Kode referral tidak dapat digunakan."));
      const amount = Number(body.discountAmount ?? 0);
      setAppliedReferralCode(code);
      setReferralDiscount(amount);
      setReferralInput(code);
      setReferralMessage(`Kode aktif. Diskon ${formatRupiah(amount)} diterapkan pada harga dasar VIP.`);
    } catch (error) {
      setAppliedReferralCode("");
      setReferralDiscount(0);
      setReferralError(error instanceof Error ? error.message : "Kode referral tidak dapat digunakan.");
    } finally {
      setReferralBusy(false);
    }
  };

  const loadingConfig = !draftReady && !freeConfigError;

  return (
    <>
      <Steps label="Tahapan" steps={steps} />
      {existing?.status === "ACTIVE" && freeConfig?.competition.groupLink && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/40 bg-success-soft p-4 text-sm">
          <span className="font-semibold text-success">Pendaftaran event kamu sudah aktif.</span>
          <a href={freeConfig.competition.groupLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl border border-brand-blue px-4 py-2 font-bold text-brand-blue-deep">Gabung grup event</a>
        </p>
      )}

      {loadingConfig && <WizardSkeleton />}
      <div className={cx("grid items-start gap-5 xl:grid-cols-[2fr_1fr]", loadingConfig && "hidden")}>
        <Card as="section" className="flex min-w-0 flex-col gap-5 sm:p-7">
          <div ref={headingRef} tabIndex={-1} className="scroll-mt-24 outline-none">
            {step === 2 && (
              <div className="flex flex-col gap-5">
                {typeChosen && (
                  <>
                    {effType === "FREE" && freeConfig && !freeConfig.freeEnabled && (
                      <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">{freeConfigError || "Jalur Gratis belum dibuka untuk event ini."}</p>
                    )}
                    {effType === "VIP" && freeConfig && !freeConfig.vipEnabled && (
                      <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">Jalur VIP belum dibuka untuk event ini.</p>
                    )}
                    {switchingTrack && <SwitchTrackNote type={type} />}
                    {blockedOtherTrack && existing && <BlockedTrackNote existing={existing} />}
                  </>
                )}
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 className="text-xl font-bold">{isTryout ? "Kampus & jurusan impian" : "Pilih mata pelajaran"}</h2>
                    <span className="text-sm text-ink-muted">
                      Jenjang {levelLabel} · {isFree ? `Jalur Gratis · maks. ${MAX_FREE} mapel` : `Jalur VIP · maks. ${MAX} mapel`}
                    </span>
                  </div>
                  <Badge tone={full ? "lime" : "blue"} className="px-3.5 py-2 text-sm">
                    <span aria-live="polite">
                      {picked.length} / {limit} dipilih
                    </span>
                  </Badge>
                </div>

                {isTryout && (
                  <fieldset className="flex flex-col gap-3">
                    <legend className="sr-only">Empat kampus dan jurusan impian</legend>
                    <p className="text-sm text-ink-muted">Kamu otomatis mengikuti ketujuh subtes. Isi empat pilihan, urut dari prioritas utama.</p>
                    {targets.map((target, i) => (
                      <div key={i} className="grid gap-2 sm:grid-cols-2">
                        {([["university", "Universitas/Kampus"], ["major", "Jurusan"]] as const).map(([field, label]) => (
                          <label key={field} className="flex flex-col gap-1 text-xs font-semibold">
                            {label} pilihan {i + 1}
                            <input
                              value={target[field]}
                              maxLength={150}
                              onChange={(event) => { const value = event.target.value; setTextValues((current) => ({ ...current, [`tryout.${i}.${field}`]: value })); }}
                              className="h-11 rounded-xl border border-line bg-surface px-3 text-sm font-normal outline-none focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10"
                            />
                          </label>
                        ))}
                      </div>
                    ))}
                  </fieldset>
                )}
                <fieldset hidden={isTryout}>
                  <legend className="sr-only">Mata pelajaran</legend>
                  <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
                    {availableSubjects.map((name) => {
                      const on = picked.includes(name);
                      const dis = !on && full;
                      const includedCount = isFree ? 5 : PRICING.vipIncludedSubjects;
                      const extra = on
                        ? picked.indexOf(name) >= includedCount
                        : picked.length >= includedCount;
                      return (
                        <label
                          key={name}
                          className={cx(
                            "flex min-h-14 items-center gap-3 rounded-[14px] border-2 px-4 text-sm font-semibold transition",
                            on ? "border-brand-blue bg-brand-blue-tint" : "border-line bg-surface",
                            dis ? "cursor-not-allowed opacity-55" : "cursor-pointer hover:border-brand-blue/50",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={dis}
                            onChange={() => toggle(name)}
                            className="size-[18px] flex-none accent-brand-blue"
                          />
                          <span className="flex-1">{name}</span>
                          {extra && (
                            <span
                              className={cx(
                                "tabular flex-none rounded-full px-2 py-0.5 text-[11px] font-bold",
                                on ? "bg-brand-blue text-white" : "bg-brand-blue-soft text-brand-blue-deep",
                              )}
                            >
                              +{formatRupiah(PRICING.vipExtraSubjectPrice)}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                {!freeConfig && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink-muted">{freeConfigError || "Memuat event dan pilihan mata pelajaran sesuai jenjang…"}</p>}
                {freeConfig && availableSubjects.length === 0 && <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">{freeConfigError || `Belum ada mata pelajaran terjadwal untuk jenjang ${levelLabel} pada event ini.`}</p>}
                {freeConfig && !packageAvailable && <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">{freeConfigError || "Event aktif, tetapi jalur Gratis dan VIP belum dibuka oleh panitia."}</p>}
                {isFree ? (
                  <div
                    aria-live="polite"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-success/40 bg-success-soft px-4 py-3"
                  >
                    <span className="flex flex-col">
                      <span className="text-xs font-semibold text-ink-muted">Jalur Gratis · {picked.length} mapel</span>
                      <span className="text-[13px] text-ink-muted">{freeExtraCount > 0 ? `${FREE_INCLUDED_SUBJECTS} mapel gratis + ${freeExtraCount} × ${formatRupiah(PRICING.vipExtraSubjectPrice)}. Bayar lewat QRIS di langkah berikutnya.` : `${FREE_INCLUDED_SUBJECTS} mapel pertama gratis; mapel ke-${FREE_INCLUDED_SUBJECTS + 1} dst. +${formatRupiah(PRICING.vipExtraSubjectPrice)}/mapel.`}</span>
                    </span>
                    <span className="tabular text-2xl font-semibold text-success">{!freeConfig ? "—" : picked.length === 0 ? "Pilih mapel" : formatRupiah(freeAmount)}</span>
                  </div>
                ) : (
                  <div
                    aria-live="polite"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-brand-blue bg-brand-blue-tint px-4 py-3"
                  >
                    <span className="flex flex-col">
                      <span className="text-xs font-semibold text-ink-muted">Total VIP · {picked.length} mapel</span>
                      <span className="text-[13px] text-ink-muted">
                        {picked.length === 0
                          ? "Pilih mapel untuk melihat total harga."
                          : vip.extraSubjects > 0
                          ? `${formatRupiah(vip.base)} + ${vip.extraSubjects} mapel tambahan × ${formatRupiah(vip.extraUnitPrice)}`
                          : `Masih termasuk harga dasar (${vip.includedSubjects} mapel)`}
                      </span>
                    </span>
                    <span className="tabular text-2xl font-semibold text-brand-blue-deep">{!freeConfig ? "—" : picked.length === 0 ? "Pilih mapel" : formatRupiah(Math.max(0, vip.total - referralDiscount))}</span>
                  </div>
                )}
                <p className="text-[13px] text-ink-muted">
                  {isFree
                    ? `Jalur Gratis maksimal ${MAX_FREE} mapel. Setelah disetujui, mapel lain bisa ditambah di halaman Event.`
                    : "Pilihan mapel dapat diubah sampai pendaftaran aktif."}
                </p>
                {effType === "VIP" && invoicedVip && (
                  <p role="status" className="rounded-2xl border border-line bg-canvas p-4 text-sm">
                    {invoicedVip.referral
                      ? <>Kode referral <b>{invoicedVip.referral.code}</b> sudah diterapkan. Diskon {formatRupiah(referralDiscount)} termasuk dalam tagihanmu.</>
                      : "Pendaftaran VIP ini dibuat tanpa kode referral, sehingga kode tidak bisa ditambahkan lagi."}
                  </p>
                )}
                {effType === "VIP" && !invoicedVip && (
                  <section aria-label="Kode referral Sobat Aksara" className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-4">
                    <label htmlFor="affiliate-referral-code" className="text-sm font-bold">Punya kode referral Sobat Aksara?</label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="affiliate-referral-code"
                        value={referralInput}
                        onChange={(event) => {
                          setReferralInput(event.target.value.toUpperCase());
                          setAppliedReferralCode("");
                          setReferralDiscount(0);
                          setReferralMessage("");
                          setReferralError("");
                        }}
                        placeholder="Masukkan kode referral"
                        maxLength={32}
                        autoCapitalize="characters"
                        className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm font-semibold uppercase outline-none focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10"
                      />
                      <Button variant="outline" className="min-h-11 px-5" disabled={referralBusy || !referralInput.trim()} onClick={() => void applyReferral()}>
                        {referralBusy ? "Memeriksa…" : appliedReferralCode && appliedReferralCode === referralInput.trim().toUpperCase() ? "Referral valid ✓" : "Cek referral"}
                      </Button>
                    </div>
                    <p className="text-xs text-ink-muted">Gunakan kode Sobat Aksara untuk mendapatkan diskon referral pada harga dasar VIP.</p>
                    {referralMessage && <p role="status" className="text-sm font-semibold text-success">{referralMessage}</p>}
                    {referralError && <p role="alert" className="text-sm font-semibold text-danger">{referralError} Kamu tetap bisa melanjutkan dengan harga normal.</p>}
                    {referralDiscount > 0 && <p className="text-sm font-bold text-brand-blue-deep">Perkiraan total setelah diskon: {formatRupiah(Math.max(0, vip.total - referralDiscount))}</p>}
                  </section>
                )}
                <NavRow
                  onBack={() => {
                    if (typeChosen) router.push(`/event?eventId=${encodeURIComponent(competitionId)}&jenis=${type === "FREE" ? "gratis" : "vip"}`);
                    else setStep(1);
                  }}
                  next={
                    <Button
                      variant="blue"
                      className="min-h-12 w-full px-6 text-[15px] sm:w-auto"
                      disabled={!freeConfig || !availableSubjects.length || !hasValidSubjectCount(picked, limit) || (isTryout && !targetsComplete)}
                      onClick={() => setStep(3)}
                    >
                      Lanjut ke ringkasan
                    </Button>
                  }
                />
              </div>
            )}

            {step === 1 && (
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1">
                  <h2 className="text-xl font-bold">Pilih jenis pendaftaran</h2>
                  <span className="text-sm text-ink-muted">
                    Gratis hingga {MAX_FREE} mapel. VIP: {priceNote}.
                  </span>
                </div>
                <div role="radiogroup" aria-label="Jenis pendaftaran" className="grid gap-4 sm:grid-cols-2">
                  <TypeOption
                    selected={effType === "FREE"}
                    onSelect={() => {
                      setType("FREE");
                      setAppliedReferralCode("");
                      setReferralDiscount(0);
                      setReferralMessage("");
                      // Sesuaikan pilihan dengan mapel yang tersedia di event Gratis (data server).
                      if (freeConfig?.subjects.length) {
                        const names = freeConfig.subjects.map((subject) => subject.name);
                        setPicked((p) => retainSelectedSubjects(p, names));
                      }
                    }}
                    disabled={!freeConfig}
                    title="Gratis"
                    price={!freeConfig ? "—" : formatRupiah(freeAmount)}
                    desc={`${MAX_FREE} mapel. Syarat: follow Instagram, unggah twibbon, tag 5 teman di komentar, bagikan poster ke Story, dan share ke 3 grup. Aktif setelah ditinjau panitia.`}
                  />
                  <TypeOption
                    selected={effType === "VIP"}
                    onSelect={() => setType("VIP")}
                    disabled={!freeConfig}
                    title="VIP"
                    price={!freeConfig ? "—" : picked.length === 0 ? `Mulai ${formatRupiah(PRICING.vipPrice)}` : formatRupiah(vip.total)}
                    badge="Aktif setelah lunas"
                    desc={`${picked.length > 0 ? `Untuk ${picked.length} mapel. ` : freeConfig ? `Hingga ${MAX} mapel. ` : ""}Bayar dengan QRIS, aktif setelah pembayaran diverifikasi panitia.`}
                  />
                </div>
                {freeConfig?.vipEnabled && (
                  <div className="flex items-center gap-4 rounded-2xl bg-brand-blue-soft p-4">
                    <Mascot pose="vip" sizes="130px" className="w-[100px] flex-none sm:w-[130px]" />
                    <p className="text-sm leading-relaxed">
                      <b className="block text-base">{effType === "VIP" ? "Pilihan mantap, Champion!" : "Mau coba VIP, Champion?"}</b>
                      Aktif setelah pembayaran diverifikasi, plus kartu VIP digital.
                    </p>
                  </div>
                )}
                {effType === "FREE" && freeConfig && !freeConfig.freeEnabled && (
                  <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">{freeConfigError || "Jalur Gratis belum dibuka untuk event ini."}</p>
                )}
                {switchingTrack && <SwitchTrackNote type={type} />}
                {blockedOtherTrack && existing && <BlockedTrackNote existing={existing} />}
                {effType === "VIP" && freeConfig && !freeConfig.vipEnabled && (
                  <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">Jalur VIP belum dibuka untuk event ini.</p>
                )}
                {freeTooMany && (
                  <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-ink">
                    <span>
                      Jalur Gratis berlaku untuk <b>{MAX_FREE} mapel</b>, kamu memilih <b>{picked.length}</b>. Pakai{" "}
                      {MAX_FREE} mapel dulu — mapel lainnya bisa ditambah +{formatRupiah(PRICING.vipExtraSubjectPrice)}/mapel di halaman
                      Event setelah pendaftaranmu disetujui.
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <Button variant="blue" className="min-h-11 px-4" onClick={() => setPicked((p) => p.slice(0, MAX_FREE))}>
                        Pakai {MAX_FREE} mapel pertama ({picked.slice(0, MAX_FREE).join(", ")})
                      </Button>
                      <Button variant="outline" className="min-h-11 px-4" onClick={() => setStep(1)}>
                        Pilih ulang mapel
                      </Button>
                    </span>
                  </div>
                )}
                {effType === "FREE" && !freeConfig && (
                  <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
                    {freeConfigError || "Memuat event dan persyaratan Gratis…"}
                  </p>
                )}
                <NavRow
                  onBack={() => setStep(1)}
                  next={
                    <Button
                      variant="blue"
                      className="min-h-12 px-6 text-[15px]"
                      disabled={!freeConfig}
                      onClick={() => {
                        setStep(2);
                      }}
                    >
                      Lanjut pilih mata pelajaran
                    </Button>
                  }
                />
              </div>
            )}

            {step === 3 && effType === "FREE" && (
              <div className="flex flex-col gap-[18px]">
                <div className="flex flex-col gap-1">
                  <h2 className="text-xl font-bold">{freeSubmitted || freeLocked ? (freeExtraFee > 0 ? "Bayar biaya mapel tambahan" : "Status pendaftaran Gratis") : blockedOtherTrack ? "Jalur Gratis tidak bisa dipilih" : freeExtraFee > 0 ? "Lengkapi syarat & bayar mapel tambahan" : "Lengkapi syarat pendaftaran gratis"}</h2>
                  <span className="text-sm text-ink-muted">{freeConfig?.competition.name ?? "Tidak ada event aktif"} · {freeSubmitted || freeLocked ? "Bukti promosi sudah terkirim ke panitia." : blockedOtherTrack ? "Pendaftaranmu di event ini sudah tercatat." : "Lengkapi seluruh bukti yang diminta. Panitia akan memeriksanya."}</span>
                </div>
                {restoredNotice && freeEditable && !freeSubmitted && (
                  <p role="status" className="rounded-xl border border-success/40 bg-success-soft p-3 text-sm font-semibold text-success">
                    Isian dan bukti yang sudah kamu pilih sebelumnya sudah dipulihkan. Lanjutkan dari sini.
                  </p>
                )}
                {switchingTrack && !freeSubmitted && <SwitchTrackNote type="FREE" />}
                {blockedOtherTrack && existing && <BlockedTrackNote existing={existing} onBackToOwnTrack={() => setType(existing.registrationType)} />}
                {freeLocked && existing && <FreeStatusCard existing={existing} />}
                {!blockedOtherTrack && (
                <div className="rounded-2xl border border-line bg-canvas p-4 text-sm">
                  <h3 className="font-bold">Ringkasan pendaftaran Gratis</h3>
                  <p className="mt-1 text-ink-muted">{freeConfig?.competition.name ?? "Tidak ada event aktif"} · {picked.length} mapel: {picked.join(", ")}</p>
                  {freeExtraCount > 0 && <p className="mt-1 text-ink-muted">{FREE_INCLUDED_SUBJECTS} mapel gratis + {freeExtraCount} mapel tambahan × {formatRupiah(PRICING.vipExtraSubjectPrice)}</p>}
                  <p className="mt-1 font-semibold">Total biaya: {formatRupiah(freeExtraFee)}</p>
                </div>
                )}
                {!freeSubmitted && freeEditable && (<>
                <a
                  href={twibbonLink}
                  {...(twibbonInternal ? { onClick: saveDraftNow } : { target: "_blank", rel: "noopener noreferrer" })}
                  className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-blue p-4 text-white transition hover:bg-brand-blue-deep dark:hover:text-brand-navy"
                >
                  <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-white/15">
                    <Icon name="image" size={20} />
                  </span>
                  <span className="flex min-w-0 flex-[1_1_200px] flex-col">
                    <span className="text-sm font-bold">Langkah pertama: pasang twibbon</span>
                    <span className="text-[13px] text-white/80">
                      {twibbonInternal
                        ? "Buat twibbon-mu dan posting di Instagram. Isianmu di sini tersimpan, nanti kamu kembali ke langkah ini."
                        : "Buat twibbon-mu, posting di Instagram, lalu kembali ke sini."}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[13px] font-bold">
                    Buka twibbon <Icon name={twibbonInternal ? "arrowRight" : "arrowUpRight"} size={16} />
                  </span>
                </a>
                {!freeConfig && (
                  <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
                    {freeConfigError || "Memuat event dan persyaratan Gratis…"}
                  </p>
                )}
                <div className="flex flex-col gap-3">
                  {freeConfig?.requirements.map((r, idx) => {
                    const files = proofs[r.id] ?? [];
                    const prior = existingSubmissions.get(r.id);
                    const usernameReady = r.sortOrder !== 1 || Boolean((textValues[r.id] ?? prior?.valueText ?? "").trim());
                    const done = (prior?.status === "APPROVED" || (isResubmission && prior?.status !== "REJECTED") || reqDone(r)) && usernameReady;
                    const canReplace = freshFree || (isResubmission && prior?.status === "REJECTED");
                    const max = r.minFiles;
                    const action = freeRequirements.find((item) => item.title === r.title);
                    const rawActionUrl = r.actionUrl || (r.sortOrder === 2 ? twibbonHref : action?.actionUrl);
                    // Twibbon internal dibuka di tab yang sama dengan jalur kembali; tautan luar tetap di tab baru.
                    const actionInternal = Boolean(rawActionUrl && isInternalTwibbonUrl(rawActionUrl));
                    const actionUrl = actionInternal ? twibbonReturnHref(competitionId, r.id) : rawActionUrl;
                    const actionLabel = r.actionLabel || action?.actionLabel || "Buka tautan resmi";
                    return (
                      <div
                        key={r.id}
                        className={cx(
                          "flex flex-col gap-3 rounded-[14px] border p-4",
                          done ? "border-success bg-success-soft/40" : "border-dashed border-line-strong",
                        )}
                      >
                        <div className="flex flex-wrap items-start gap-3">
                          <span
                            className={cx(
                              "flex size-7 flex-none items-center justify-center rounded-full text-xs font-bold",
                              done ? "bg-success text-white dark:text-brand-navy" : "bg-brand-blue-soft text-brand-blue-deep",
                            )}
                          >
                            {done ? <Icon name="check" size={14} strokeWidth={3} /> : idx + 1}
                          </span>
                          <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
                            <span className="text-sm font-semibold">{r.title}</span>
                            <span className="text-xs leading-relaxed text-ink-muted">{r.description}</span>
                            {r.sortOrder === 1 && (
                              <label className="mt-1 flex flex-col gap-1 text-xs font-semibold text-ink-muted">
                                Username Instagram
                                <input
                                  value={textValues[r.id] ?? prior?.valueText ?? ""}
                                  onChange={(event) => setTextValues((values) => ({ ...values, [r.id]: event.target.value }))}
                                  disabled={!canReplace}
                                  maxLength={100}
                                  required
                                  placeholder="contoh: @namaakun"
                                  className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-normal text-ink"
                                />
                              </label>
                            )}
                            {actionUrl && (
                              <a
                                href={actionUrl}
                                {...(actionInternal ? { onClick: saveDraftNow } : { target: "_blank", rel: "noopener noreferrer" })}
                                className="inline-flex items-center gap-1 self-start text-xs font-bold text-brand-blue-deep underline underline-offset-2"
                              >
                                {actionLabel} <Icon name={actionInternal ? "arrowRight" : "arrowUpRight"} size={13} />
                              </a>
                            )}
                            {prior && <span className="text-xs font-semibold text-ink-muted">Status bukti: {prior.status === "APPROVED" ? "Disetujui" : prior.status === "REJECTED" ? "Perlu unggah ulang" : "Sudah terkirim"}{prior.reviewNote ? ` · ${prior.reviewNote}` : ""}</span>}
                            <span className="text-xs text-ink-muted">
                              JPG/PNG/WebP · maks. 4 MB
                              {r.minFiles > 1 && (
                                <>
                                  {" "}
                                  ·{" "}
                                  <b className={done ? "text-success" : "text-ink"}>
                                    {files.length}/{r.minFiles} bukti
                                  </b>
                                </>
                              )}
                            </span>
                          </span>
                          {canReplace && files.length < max && (
                            <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border-[1.5px] border-brand-blue bg-surface px-4 text-[13px] font-bold text-brand-blue-deep focus-within:outline-3 focus-within:outline-brand-blue hover:bg-brand-blue-soft">
                              <Icon name="plus" size={15} />
                              {files.length ? "Tambah bukti" : r.minFiles > 1 ? `Unggah ${r.minFiles} bukti` : "Unggah bukti"}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple={r.minFiles > 1}
                                className="sr-only"
                                aria-label={`Unggah bukti: ${r.title}`}
                                onChange={(e) => {
                                  addProofs(r.id, e.target.files, max);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          )}
                        </div>
                        {files.length > 0 && (
                          <ul className="flex flex-wrap gap-2 pl-10">
                            {files.map((file, i) => (
                              <li
                                key={`${file.file.name}-${i}`}
                                className="flex max-w-full items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold ring-1 ring-line"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau berkas lokal (blob URL). */}
                                <img src={file.previewUrl} alt={`Pratinjau ${file.file.name}`} className="size-9 rounded-md object-cover" />
                                <Icon name="image" size={13} />
                                <span className="max-w-[160px] truncate">{file.file.name}</span>
                                <button
                                  type="button"
                                  aria-label={`Hapus ${file.file.name}`}
                                  onClick={() => removeProof(r.id, i)}
                                  className="text-ink-muted hover:text-danger"
                                >
                                  <Icon name="close" size={13} />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
                <label className="flex items-start gap-2 text-sm text-ink-muted">
                  <input type="checkbox" checked={agreeFreeTerms} onChange={(event) => setAgreeFreeTerms(event.target.checked)} className="mt-1 accent-brand-blue" />
                  <span>Saya menyetujui syarat dan ketentuan pendaftaran event.</span>
                </label>
                {!allReqDone && freeConfig && (
                  <p className="text-[13px] text-ink-muted">
                    Tombol kirim aktif setelah semua syarat punya bukti (
                    {freeConfig.requirements.filter((requirement) => reqDone(requirement) && (requirement.sortOrder !== 1 || Boolean((textValues[requirement.id] ?? existingSubmissions.get(requirement.id)?.valueText ?? "").trim()))).length}/{freeConfig.requirements.length} selesai).
                  </p>
                )}
                {freeSubmissionError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{freeSubmissionError}</p>}
                <NavRow
                  onBack={() => setStep(2)}
                  next={
                    <Button
                      variant="blue"
                      className="min-h-12 px-6 text-[15px]"
                      disabled={!allReqDone || !agreeFreeTerms || submittingFree || !freeConfig}
                      onClick={() => void submitFreeRegistration()}
                    >
                      {submittingFree ? "Mengirim…" : freeExtraFee > 0 && vipProof ? "Kirim pendaftaran & bukti bayar" : "Kirim untuk ditinjau"}
                    </Button>
                  }
                />
                </>)}
                {freeExtraFee > 0 && !blockedOtherTrack && (
                  <section aria-labelledby="free-extra-fee-title" className="flex flex-col gap-4 rounded-2xl border border-brand-blue/30 bg-brand-blue-tint p-4 sm:flex-row sm:items-start">
                    <div className="flex flex-none flex-col items-center gap-3 self-center sm:self-start">
                      <PaymentLogo />
                      <StaticQrisImage className="w-full max-w-[260px]" />
                      {vipPayment && <span className="text-xs font-bold text-ink-muted">Status: {paymentStatusLabel(vipPayment.status)}</span>}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-3">
                      <div className="flex flex-col gap-1">
                        <h3 id="free-extra-fee-title" className="font-bold">Biaya mapel tambahan</h3>
                        <span className="tabular text-[28px] leading-tight font-semibold">{formatRupiah(freeExtraFee)}</span>
                        <span className="text-[13px] text-ink-muted">{freeExtraCount} mapel di atas {FREE_INCLUDED_SUBJECTS} mapel gratis × {formatRupiah(PRICING.vipExtraSubjectPrice)}</span>
                      </div>
                      <ol className="list-decimal pl-[18px] text-[13px] leading-[1.7] text-ink-muted">
                        <li>Pindai QRIS panitia dan bayar tepat {formatRupiah(freeExtraFee)}.</li>
                        <li>Pilih tangkapan layar bukti pembayaran.</li>
                        <li>{freeSubmitted ? "Tekan Kirim Bukti Pembayaran." : "Bukti dikirim otomatis bersama pendaftaran (bisa juga diunggah nanti di halaman ini atau menu Pembayaran)."}</li>
                      </ol>
                      {freeSubmitted ? vipProofSection : vipPayment?.status !== "PAID" && vipPayment?.status !== "PENDING_VERIFICATION" && proofPicker}
                      {vipPayment?.status === "PAID" && <p role="status" className="text-sm font-semibold text-success">Biaya dibayar; menunggu persetujuan bukti promosi.</p>}
                      {vipPayment?.status === "PENDING_VERIFICATION" && <p role="status" className="text-sm font-semibold text-warning">Bukti pembayaran menunggu verifikasi admin.</p>}
                      {vipError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{vipError}</p>}
                      <p className="text-xs text-ink-muted">Pendaftaran aktif setelah bukti promosi dan pembayaran disetujui panitia.</p>
                    </div>
                  </section>
                )}
              </div>
            )}

            {step === 3 && effType === "VIP" && (
              <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
                <div className="flex max-w-full flex-none flex-col items-center gap-3 rounded-[20px] border border-line p-4">
                  <PaymentLogo />
                  <StaticQrisImage />
                  <span className="text-xs font-bold tracking-[1px] text-ink-muted">QRIS statis panitia{vipPayment ? ` · tagihan ${vipPayment.id.slice(0, 8)}` : ""}</span>
                </div>
                <div className="flex w-full min-w-0 flex-1 flex-col gap-3.5">
                  <h2 className="text-xl font-bold">Bayar dengan QRIS</h2>
                  <div className="rounded-xl bg-canvas p-3 text-sm"><p className="font-bold">Ringkasan pesanan · VIP</p><p className="mt-1 text-ink-muted">{freeConfig?.competition.name} · {picked.length} mapel: {picked.join(", ")}</p></div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13px] text-ink-muted">Total pembayaran</span>
                    <span className="tabular text-[30px] leading-tight font-semibold">
                      {formatRupiah(Math.max(0, vip.total - referralDiscount))}
                    </span>
                    <PriceLines vip={vip} referralDiscount={referralDiscount} />
                  </div>
                  {vipPayment && <span className="self-start rounded-[10px] bg-warning-soft px-3 py-2 text-[13px] font-bold text-warning">Status: {paymentStatusLabel(vipPayment.status)}</span>}
                  <ol className="list-decimal pl-[18px] text-[13px] leading-[1.7] text-ink-muted">
                    <li>Buka aplikasi pembayaran yang mendukung QRIS.</li>
                    <li>Pindai QRIS statis panitia dan masukkan nominal tagihan dengan tepat.</li>
                    <li>Unggah bukti pembayaran; admin akan memeriksa dan memperbarui status.</li>
                  </ol>
                  {switchingTrack && !vipPayment && <SwitchTrackNote type="VIP" />}
                  {blockedOtherTrack && existing ? <BlockedTrackNote existing={existing} onBackToOwnTrack={() => setType(existing.registrationType)} /> : vipProofSection}
                  {!vipPayment && <Button variant="outline" className="min-h-12 self-start px-5" onClick={() => setStep(2)}>Ganti jenis</Button>}
                  {vipError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{vipError}</p>}
                  <p className="text-xs text-ink-muted">
                    QRIS atau unggahan bukti tidak mengaktifkan pendaftaran. Status berubah menjadi lunas hanya setelah admin menyetujui bukti.
                  </p>
                </div>
              </div>
            )}

            {step === 4 && (
              <div role="status" className="flex flex-col items-center gap-3.5 py-6 text-center">
                <Mascot pose={effType === "VIP" ? "selebrasi" : "menunggu"} sizes="144px" className="aksa-hidup w-36" />
                <span className="flex size-[72px] items-center justify-center rounded-full bg-brand-lime text-brand-navy">
                  <Icon name="check" size={32} strokeWidth={2.5} />
                </span>
                <h2 className="text-[22px] font-semibold">
                  {effType === "VIP" ? "Pembayaran berhasil, pendaftaran aktif" : "Bukti pendaftaran terkirim"}
                </h2>
                <p className="max-w-[420px] text-sm leading-relaxed text-ink-muted">
                  {effType === "VIP"
                    ? "Pembayaran telah dikonfirmasi dan pendaftaran aktif. Jadwal ujian dapat dilihat di Kompetisi Saya."
                    : `Bukti pendaftaran ${freeRegistrationId} menunggu verifikasi panitia. Status dapat dipantau di Kompetisi Saya.`}
                </p>
                {effType === "VIP" && VIP_CARD_AVAILABLE && (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <VipCard width={220} />
                    <span className="text-xs text-ink-muted">Kartu VIP-mu sudah aktif. Klik untuk membalik.</span>
                  </div>
                )}
                <ButtonLink href="/kompetisi" variant="blue" className="min-h-12 px-6 text-[15px]">
                  Masuk Kompetisi Saya
                </ButtonLink>
              </div>
            )}
          </div>
        </Card>

        <Card as="section" aria-label="Ringkasan pendaftaran" className="flex flex-col gap-4">
          <h2 className="text-[17px] font-bold">Ringkasan</h2>
          <dl className="flex flex-col gap-2.5 text-[13px]">
            <SummaryRow label="Event" value={freeConfig?.competition.name ?? "Tidak ada event aktif"} />
            <SummaryRow label="Jenjang" value={levelLabel} />
            <SummaryRow label="Jenis" value={effType === "VIP" ? "VIP" : "Gratis"} />
          </dl>
          <div className="flex flex-col gap-2 border-t border-line-soft pt-3.5">
            <span className="text-[13px] font-semibold text-ink-muted">
              Mapel dipilih ({picked.length})
            </span>
            {picked.length === 0 ? (
              <span className="text-[13px] text-ink-muted">Belum ada mapel dipilih.</span>
            ) : (
              <ul className="flex flex-col gap-2">
                {picked.map((c) => (
                  <li key={c} className="flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
                    {c}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {effType === "VIP" && picked.length > 0 && (
            <div className="border-t border-line-soft pt-3.5">
              <PriceLines vip={vip} referralDiscount={referralDiscount} />
            </div>
          )}
          <div className="flex items-center justify-between border-t border-line-soft pt-3.5">
            <span className="text-sm font-semibold">Total</span>
            <span className="tabular text-[22px] font-semibold">{total === null ? "Pilih mapel" : formatRupiah(total)}</span>
          </div>
        </Card>
      </div>
    </>
  );
}

function TypeOption({
  selected,
  onSelect,
  title,
  price,
  desc,
  badge,
  disabled,
}: {
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
  title: string;
  price: string;
  desc: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={onSelect}
      className={cx(
        "flex flex-col gap-2.5 rounded-[20px] border-2 p-5 text-left transition sm:p-[22px]",
        selected ? "border-brand-blue bg-brand-blue-tint" : "border-line bg-surface hover:border-brand-blue/50",
        disabled && "cursor-not-allowed opacity-55 hover:border-line",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-lg font-semibold">{title}</span>
        {badge && <Badge tone="lime">{badge}</Badge>}
      </span>
      <span className="tabular text-[26px] leading-tight font-semibold">{price}</span>
      <span className="text-[13px] leading-normal text-ink-muted">{desc}</span>
    </button>
  );
}

/** Catatan pindah jalur: pendaftaran lama berjenis lain akan diganti saat form dikirim. */
function SwitchTrackNote({ type }: { type: RegType }) {
  return (
    <p role="note" className="rounded-xl border border-warning-line bg-warning-soft p-3 text-sm text-warning-ink">
      {type === "FREE"
        ? "Kamu sebelumnya memilih VIP dan belum membayar. Kalau lanjut lewat Gratis, tagihan VIP otomatis dibatalkan."
        : "Pendaftaran Gratis-mu akan diganti menjadi VIP."}
    </p>
  );
}

/** Pendaftaran berjenis lain yang sudah aktif / pembayarannya sedang diperiksa: jalur tidak bisa diganti. */
function BlockedTrackNote({ existing, onBackToOwnTrack }: { existing: ExistingRegistration; onBackToOwnTrack?: () => void }) {
  const own = existing.registrationType === "VIP" ? "VIP" : "Gratis";
  const reason = existing.status === "ACTIVE"
    ? `Kamu sudah terdaftar lewat jalur ${own} dan pendaftaranmu sudah aktif.`
    : existing.payment?.status === "PENDING_VERIFICATION"
      ? `Kamu sudah memilih jalur ${own} dan bukti pembayaranmu sedang diperiksa panitia.`
      : existing.payment?.status === "PAID"
        ? `Pembayaran jalur ${own}-mu sudah lunas.`
        : `Kamu sudah terdaftar lewat jalur ${own}.`;
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-ink">
      <span>{reason} Jalur pendaftaran tidak bisa diganti lagi.</span>
      <span className="flex flex-wrap gap-2">
        {onBackToOwnTrack && (
          <Button variant="blue" className="min-h-11 px-4" onClick={onBackToOwnTrack}>
            Lihat pendaftaran {own}
          </Button>
        )}
        <ButtonLink href="/beranda" variant="outline" className="min-h-11 px-4">Ke Beranda</ButtonLink>
      </span>
    </div>
  );
}

/** Status pendaftaran Gratis yang sudah dikirim (tidak bisa diisi ulang kecuali ditolak). */
function FreeStatusCard({ existing }: { existing: ExistingRegistration }) {
  const text = existing.status === "PENDING_REVIEW"
    ? "Bukti sudah terkirim, menunggu ditinjau panitia."
    : existing.status === "ACTIVE"
      ? "Pendaftaran Gratis-mu sudah disetujui dan aktif."
      : existing.status === "AWAITING_PAYMENT"
        ? "Menunggu pembayaran biaya mapel tambahan."
        : "Pendaftaran Gratis-mu sudah tercatat.";
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/40 bg-success-soft p-4 text-sm">
      <span className="flex items-center gap-2 font-semibold text-success">
        <Icon name="check" size={16} strokeWidth={2.5} /> {text}
      </span>
      <ButtonLink href="/beranda" variant="outline" className="min-h-11 px-4">Pantau di Beranda</ButtonLink>
    </div>
  );
}

/** Kerangka tampilan saat data event & mapel masih dimuat. */
function WizardSkeleton() {
  const bar = "animate-pulse rounded-lg bg-canvas";
  return (
    <div role="status" aria-label="Memuat pendaftaran" className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
      <Card as="section" className="flex flex-col gap-5 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-2">
            <span className={cx(bar, "h-6 w-48")} />
            <span className={cx(bar, "h-4 w-64")} />
          </div>
          <span className={cx(bar, "h-8 w-24 rounded-full")} />
        </div>
        <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <span key={i} className={cx(bar, "h-12 rounded-[14px]")} />)}
        </div>
        <span className={cx(bar, "h-16 rounded-2xl")} />
        <div className="flex justify-between gap-3">
          <span className={cx(bar, "h-12 w-24 rounded-xl")} />
          <span className={cx(bar, "h-12 w-44 rounded-xl")} />
        </div>
      </Card>
      <Card className="flex flex-col gap-4">
        <span className={cx(bar, "h-5 w-28")} />
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex justify-between gap-3">
            <span className={cx(bar, "h-4 w-16")} />
            <span className={cx(bar, "h-4 w-28")} />
          </div>
        ))}
        <span className={cx(bar, "h-px w-full")} />
        <div className="flex justify-between gap-3">
          <span className={cx(bar, "h-5 w-14")} />
          <span className={cx(bar, "h-7 w-32")} />
        </div>
      </Card>
      <span className="sr-only">Memuat event dan pilihan mata pelajaran…</span>
    </div>
  );
}

function NavRow({ onBack, next }: { onBack: () => void; next: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
      <Button variant="outline" className="min-h-12 px-5" onClick={onBack}>
        Kembali
      </Button>
      {next}
    </div>
  );
}

/** Rincian harga VIP: dasar + mapel tambahan. */
function PriceLines({ vip, referralDiscount = 0 }: { vip: ReturnType<typeof vipPriceBreakdown>; referralDiscount?: number }) {
  return (
    <dl className="flex flex-col gap-1.5 text-[13px]">
      <div className="flex justify-between gap-3">
        <dt className="text-ink-muted">VIP (termasuk {vip.includedSubjects} mapel)</dt>
        <dd className="tabular font-semibold">{formatRupiah(vip.base)}</dd>
      </div>
      {referralDiscount > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted">Diskon referral pada harga dasar</dt>
          <dd className="tabular font-semibold text-success">−{formatRupiah(referralDiscount)}</dd>
        </div>
      )}
      {vip.extraSubjects > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted">
            Mapel tambahan {vip.extraSubjects} × {formatRupiah(vip.extraUnitPrice)}
          </dt>
          <dd className="tabular font-semibold">{formatRupiah(vip.extraTotal)}</dd>
        </div>
      )}
    </dl>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-bold">{value}</dd>
    </div>
  );
}

function paymentStatusLabel(status: string) {
  return ({ PENDING: "Menunggu pembayaran", PROCESSING: "Pembayaran diproses", PENDING_VERIFICATION: "Menunggu verifikasi panitia", REJECTED: "Bukti ditolak · unggah ulang", PAID: "Terverifikasi", EXPIRED: "Tagihan kedaluwarsa", FAILED: "Tagihan gagal" } as Record<string, string>)[status] ?? status;
}

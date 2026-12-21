export const VIP_EARLY_BENEFIT_LIMIT = 300;
export const VIP_INITIAL_LOYALTY_POINTS = 5;

export const FREE_EVIDENCE_RULES = [
  { title: "Follow Instagram", minFiles: 1 },
  { title: "Upload Twibbon", minFiles: 1 },
  { title: "Komen dan ajak minimal tag 5 teman di komentar", minFiles: 1 },
  { title: "Share poster ke Instagram Story", minFiles: 1 },
  { title: "Share poster ke 3 grup", minFiles: 3 },
] as const;

/** Batas jumlah bukti per syarat yang boleh diatur admin. */
export const MAX_REQUIREMENT_FILES = 5;

/**
 * Konfigurasi syarat Gratis dianggap utuh bila ada 5 syarat berurutan 1–5 (urutan 1 = Instagram + username,
 * urutan 2 = twibbon). Judul, keterangan, tautan, dan jumlah bukti (1–5) boleh diubah admin per event.
 */
export function isCurrentFreeEvidenceConfiguration(requirements: readonly { title: string; minFiles: number; sortOrder: number }[]) {
  return requirements.length === FREE_EVIDENCE_RULES.length && requirements.every((item, index) =>
    item.title.trim().length > 0 &&
    item.sortOrder === index + 1 &&
    Number.isInteger(item.minFiles) && item.minFiles >= 1 && item.minFiles <= MAX_REQUIREMENT_FILES,
  );
}

/** Ordinals are based on all prior allocations, not the current active count. */
export function nextVipOrdinal(maxAllocatedOrdinal: number | null | undefined) {
  return (maxAllocatedOrdinal ?? 0) + 1;
}

export function isVipEarlyEligible(ordinal: number, limit = VIP_EARLY_BENEFIT_LIMIT) {
  return Number.isInteger(ordinal) && ordinal >= 1 && ordinal <= limit;
}

export function hasRequiredEvidence(fileCount: number, minimumFiles: number) {
  return Number.isInteger(fileCount) && fileCount >= minimumFiles && minimumFiles > 0;
}

/** Jalur Gratis: lima mapel pertama tanpa biaya; mapel setelahnya berbayar (+Rp10.000/mapel). */
export const FREE_INCLUDED_SUBJECTS = 5;

/** Kuota peserta penerima kisi-kisi per event (Gratis + VIP) yang boleh diatur admin. */
export const KISI_QUOTA_MIN = 250;
export const KISI_QUOTA_MAX = 500;

/** Jumlah mapel tambahan berbayar (di atas mapel yang sudah termasuk paket). */
export function extraPaidSubjects(type: "VIP" | "FREE", subjectCount: number, vipIncludedSubjects: number) {
  const included = type === "VIP" ? Math.max(0, vipIncludedSubjects) : FREE_INCLUDED_SUBJECTS;
  return Math.max(0, subjectCount - included);
}

/**
 * Jatah mapel kisi-kisi: dasar paket (Gratis 1, VIP 2; pengaturan event tidak bisa menaikkan batas ini)
 * ditambah satu untuk setiap mapel tambahan berbayar (+Rp10.000/mapel).
 */
export function kisiAllowance(type: "VIP" | "FREE", configured: number, extraSubjects = 0) {
  const base = Math.max(0, Math.min(type === "VIP" ? 2 : 1, configured));
  return base + Math.max(0, Math.floor(extraSubjects));
}

export function hasKisiEntitlement(input: {
  status: string;
  registrationType: "VIP" | "FREE";
  earlySlotGranted: boolean;
  priceAmount: bigint;
  paidAmounts: readonly bigint[];
}) {
  const paymentVerified = (input.registrationType === "FREE" && input.priceAmount === BigInt(0)) || input.paidAmounts.some((amount) => amount === input.priceAmount);
  return input.status === "ACTIVE" && input.earlySlotGranted && paymentVerified;
}

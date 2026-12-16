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

/** Hard cap package-based kisi access even if an event's legacy setting is higher. */
export function kisiAllowance(type: "VIP" | "FREE", configured: number) {
  return Math.max(0, Math.min(type === "VIP" ? 2 : 1, configured));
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

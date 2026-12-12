export type ReviewablePaymentStatus = "PENDING" | "PROCESSING" | "PENDING_VERIFICATION" | "REJECTED" | "PAID" | "FAILED" | "EXPIRED" | "CANCELLED";

/** Alasan mengapa sebuah transaksi tidak menerima bukti. Kode ini dikirim ke klien apa adanya. */
export type ProofBlockReason = "PAYMENT_EXPIRED" | "PAYMENT_ALREADY_SUBMITTED" | "PAYMENT_PAID" | "PAYMENT_FINAL";

/**
 * Mengembalikan alasan penolakan, atau null bila bukti boleh diunggah.
 * Penolakan admin membuka kesempatan unggah ulang pada transaksi yang sama, walau
 * batas waktu QRIS awal terlewati. Status PENDING/PROCESSING tetap menghormati expiry.
 */
export function proofBlockReason(status: ReviewablePaymentStatus, expiresAt: Date, now = new Date()): ProofBlockReason | null {
  if (status === "REJECTED") return null;
  if (status === "PENDING" || status === "PROCESSING") return expiresAt.getTime() > now.getTime() ? null : "PAYMENT_EXPIRED";
  if (status === "EXPIRED") return "PAYMENT_EXPIRED";
  if (status === "PENDING_VERIFICATION") return "PAYMENT_ALREADY_SUBMITTED";
  if (status === "PAID") return "PAYMENT_PAID";
  return "PAYMENT_FINAL";
}

export function canUploadPaymentProof(status: ReviewablePaymentStatus, expiresAt: Date, now = new Date()) {
  return proofBlockReason(status, expiresAt, now) === null;
}

/** A file upload is staging only; only an explicit submit advances payment status. */
export function paymentStatusAfterProofUpload(status: ReviewablePaymentStatus) {
  return status;
}

export function canReviewUploadedProof(status: ReviewablePaymentStatus, hasProof: boolean) {
  return status === "PENDING_VERIFICATION" && hasProof;
}

export function canSubmitPaymentProof(status: ReviewablePaymentStatus, expiresAt: Date, hasUploadedProof: boolean, now = new Date()) {
  return canUploadPaymentProof(status, expiresAt, now) && hasUploadedProof;
}

export function paymentStatusAfterProofSubmit(status: ReviewablePaymentStatus, expiresAt: Date, hasUploadedProof: boolean, now = new Date()) {
  return canSubmitPaymentProof(status, expiresAt, hasUploadedProof, now) ? "PENDING_VERIFICATION" as const : null;
}

export function isAllowedPaymentTransition(from: ReviewablePaymentStatus, to: ReviewablePaymentStatus) {
  if (from === to) return true;
  const allowed: Record<ReviewablePaymentStatus, ReviewablePaymentStatus[]> = {
    PENDING: ["PROCESSING", "PENDING_VERIFICATION", "PAID", "FAILED", "EXPIRED", "CANCELLED"],
    PROCESSING: ["PENDING_VERIFICATION", "PAID", "FAILED", "EXPIRED", "CANCELLED"],
    PENDING_VERIFICATION: ["PAID", "REJECTED"],
    REJECTED: ["PENDING_VERIFICATION", "PAID"],
    PAID: [], FAILED: [], EXPIRED: ["PAID"], CANCELLED: [],
  };
  return allowed[from].includes(to);
}

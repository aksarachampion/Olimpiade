/**
 * Log diagnostik penolakan bukti pembayaran. Hanya memuat ID transaksi, status, alasan, dan waktu server.
 * JANGAN menambah token, email, nama, password, atau isi berkas di sini.
 */
export type ProofRejectionLog = {
  route: "UPLOAD" | "SUBMIT";
  checkpoint: string;
  reason: string;
  httpStatus: number;
  paymentId: string;
  paymentStatus?: string;
  expiresAt?: Date;
};

export function logProofRejection(event: ProofRejectionLog) {
  const serverNow = new Date();
  console.warn(
    "[payment-proof]",
    JSON.stringify({
      ...event,
      expiresAt: event.expiresAt?.toISOString(),
      expired: event.expiresAt ? event.expiresAt.getTime() <= serverNow.getTime() : undefined,
      serverTime: serverNow.toISOString(),
    }),
  );
}

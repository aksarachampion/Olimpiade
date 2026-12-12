import test from "node:test";
import assert from "node:assert/strict";
import { proofBlockReason, canUploadPaymentProof } from "../src/server/modules/payments/policies.ts";

const now = new Date("2026-12-13T10:00:00Z");
const future = new Date("2026-12-13T11:00:00Z");
const past = new Date("2026-12-13T09:00:00Z");

test("tagihan PENDING yang belum kedaluwarsa menerima bukti", () => {
  assert.equal(proofBlockReason("PENDING", future, now), null);
  assert.equal(canUploadPaymentProof("PENDING", future, now), true);
});

test("tagihan PENDING yang sudah kedaluwarsa ditolak dengan alasan PAYMENT_EXPIRED", () => {
  assert.equal(proofBlockReason("PENDING", past, now), "PAYMENT_EXPIRED");
  assert.equal(canUploadPaymentProof("PENDING", past, now), false);
});

test("REJECTED boleh unggah ulang walau batas waktu awal sudah lewat", () => {
  assert.equal(proofBlockReason("REJECTED", past, now), null);
});

test("PENDING_VERIFICATION, PAID, dan status final memberi alasan yang berbeda", () => {
  assert.equal(proofBlockReason("PENDING_VERIFICATION", future, now), "PAYMENT_ALREADY_SUBMITTED");
  assert.equal(proofBlockReason("PAID", future, now), "PAYMENT_PAID");
  assert.equal(proofBlockReason("FAILED", future, now), "PAYMENT_FINAL");
  assert.equal(proofBlockReason("CANCELLED", future, now), "PAYMENT_FINAL");
});

test("tagihan berstatus EXPIRED diperlakukan sebagai kedaluwarsa", () => {
  assert.equal(proofBlockReason("EXPIRED", future, now), "PAYMENT_EXPIRED");
});

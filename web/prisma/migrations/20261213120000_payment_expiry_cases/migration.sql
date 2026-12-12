-- Kasus "sudah bayar" untuk tagihan kedaluwarsa. Aditif: tidak mengubah tabel payments atau datanya.
CREATE TYPE "ExpiredPaymentCaseStatus" AS ENUM ('AWAITING_REVIEW', 'REJECTED', 'APPROVED');

CREATE TABLE "payment_expiry_cases" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "status" "ExpiredPaymentCaseStatus" NOT NULL DEFAULT 'AWAITING_REVIEW',
    "proof_file_key" TEXT,
    "proof_uploaded_at" TIMESTAMPTZ,
    "proof_upload_key" TEXT,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ,
    "review_note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "payment_expiry_cases_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "payment_expiry_cases_payment_id_key" ON "payment_expiry_cases"("payment_id");
CREATE INDEX "payment_expiry_cases_status_created_at_idx" ON "payment_expiry_cases"("status", "created_at");

ALTER TABLE "payment_expiry_cases" ADD CONSTRAINT "payment_expiry_cases_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_expiry_cases" ADD CONSTRAINT "payment_expiry_cases_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

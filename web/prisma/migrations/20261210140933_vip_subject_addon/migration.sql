-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('REGISTRATION', 'SUBJECT_ADDON');

-- AlterTable
ALTER TABLE "competitions" ALTER COLUMN "max_subjects_vip" SET DEFAULT 10,
ALTER COLUMN "vip_included_subjects" SET DEFAULT 5;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "addon_subject_ids" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "purpose" "PaymentPurpose" NOT NULL DEFAULT 'REGISTRATION';

-- AlterTable
ALTER TABLE "registration_subjects" ADD COLUMN     "added_by_payment_id" UUID;

-- AddForeignKey
ALTER TABLE "registration_subjects" ADD CONSTRAINT "registration_subjects_added_by_payment_id_fkey" FOREIGN KEY ("added_by_payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- UQ-15 diperbarui: satu pembayaran PAID per pendaftaran hanya untuk tagihan pendaftaran;
-- tagihan tambah mapel boleh lebih dari satu.
DROP INDEX IF EXISTS "uq_payments_one_paid";
CREATE UNIQUE INDEX "uq_payments_one_paid" ON "payments"("registration_id") WHERE "status" = 'PAID' AND "purpose" = 'REGISTRATION';

ALTER TABLE "payments"
  ADD CONSTRAINT "ck_payments_addon_subjects" CHECK (
    ("purpose" = 'REGISTRATION' AND cardinality("addon_subject_ids") = 0)
    OR ("purpose" = 'SUBJECT_ADDON' AND cardinality("addon_subject_ids") > 0)
  );

-- Aturan harga baru: Rp35.000 sudah termasuk 5 mapel, maksimal 10 mapel untuk VIP.
UPDATE "competitions" SET "vip_included_subjects" = 5, "max_subjects_vip" = 10 WHERE "slug" = 'aksara-champion-2026';

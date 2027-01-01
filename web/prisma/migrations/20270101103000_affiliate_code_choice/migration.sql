CREATE TYPE "AffiliateCodeMode" AS ENUM ('AUTO', 'CUSTOM');
CREATE TYPE "AffiliateCodeReviewStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "affiliate_applications"
  ADD COLUMN "code_mode" "AffiliateCodeMode" NOT NULL DEFAULT 'AUTO',
  ADD COLUMN "requested_code" TEXT,
  ADD COLUMN "normalized_requested_code" TEXT,
  ADD COLUMN "code_review_status" "AffiliateCodeReviewStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
  ADD COLUMN "code_reviewed_at" TIMESTAMPTZ,
  ADD COLUMN "code_reviewed_by" UUID,
  ADD COLUMN "code_review_note" TEXT,
  ADD CONSTRAINT "affiliate_applications_code_reviewed_by_fkey" FOREIGN KEY ("code_reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "affiliate_applications_program_id_normalized_requested_code_key"
  ON "affiliate_applications"("program_id", "normalized_requested_code")
  WHERE "normalized_requested_code" IS NOT NULL AND "code_review_status" IN ('PENDING', 'APPROVED');

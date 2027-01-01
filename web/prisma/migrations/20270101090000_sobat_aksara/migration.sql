CREATE TYPE "AffiliateApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "AffiliateStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "AffiliateReferralStatus" AS ENUM ('WAITING_PAYMENT', 'WAITING_VERIFICATION', 'VALID', 'CANCELLED', 'REVERSED');
CREATE TYPE "AffiliatePayoutStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'PAID');

CREATE TABLE "affiliate_programs" (
  "id" UUID NOT NULL,
  "competition_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "referral_discount" BIGINT NOT NULL DEFAULT 5000,
  "minimum_payout_referrals" INTEGER NOT NULL DEFAULT 5,
  "whatsapp_group_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT false,
  "config_version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "affiliate_programs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_programs_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_programs_referral_discount_check" CHECK ("referral_discount" >= 0),
  CONSTRAINT "affiliate_programs_minimum_payout_referrals_check" CHECK ("minimum_payout_referrals" > 0)
);
CREATE UNIQUE INDEX "affiliate_programs_competition_id_key" ON "affiliate_programs"("competition_id");

CREATE TABLE "affiliate_fee_tiers" (
  "id" UUID NOT NULL,
  "program_id" UUID NOT NULL,
  "minimum_referrals" INTEGER NOT NULL,
  "maximum_referrals" INTEGER,
  "fee_amount" BIGINT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "affiliate_fee_tiers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_fee_tiers_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "affiliate_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "affiliate_fee_tiers_range_check" CHECK ("minimum_referrals" > 0 AND ("maximum_referrals" IS NULL OR "maximum_referrals" >= "minimum_referrals")),
  CONSTRAINT "affiliate_fee_tiers_amount_check" CHECK ("fee_amount" >= 0)
);
CREATE INDEX "affiliate_fee_tiers_program_id_sort_order_idx" ON "affiliate_fee_tiers"("program_id", "sort_order");

CREATE TABLE "affiliate_bonus_tiers" (
  "id" UUID NOT NULL,
  "program_id" UUID NOT NULL,
  "minimum_referrals" INTEGER NOT NULL,
  "maximum_referrals" INTEGER,
  "bonus_per_referral" BIGINT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "affiliate_bonus_tiers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_bonus_tiers_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "affiliate_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "affiliate_bonus_tiers_range_check" CHECK ("minimum_referrals" > 0 AND ("maximum_referrals" IS NULL OR "maximum_referrals" >= "minimum_referrals")),
  CONSTRAINT "affiliate_bonus_tiers_amount_check" CHECK ("bonus_per_referral" >= 0)
);
CREATE INDEX "affiliate_bonus_tiers_program_id_sort_order_idx" ON "affiliate_bonus_tiers"("program_id", "sort_order");

CREATE TABLE "affiliate_applications" (
  "id" UUID NOT NULL,
  "program_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "status" "AffiliateApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMPTZ,
  "reviewed_by" UUID,
  "review_note" TEXT,
  CONSTRAINT "affiliate_applications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_applications_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "affiliate_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_applications_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "affiliate_applications_program_id_user_id_key" ON "affiliate_applications"("program_id", "user_id");
CREATE INDEX "affiliate_applications_program_id_status_submitted_at_idx" ON "affiliate_applications"("program_id", "status", "submitted_at");

CREATE TABLE "affiliates" (
  "id" UUID NOT NULL,
  "program_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "application_id" UUID NOT NULL,
  "status" "AffiliateStatus" NOT NULL DEFAULT 'ACTIVE',
  "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "affiliates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliates_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "affiliate_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliates_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "affiliate_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "affiliates_program_id_user_id_key" ON "affiliates"("program_id", "user_id");
CREATE UNIQUE INDEX "affiliates_application_id_key" ON "affiliates"("application_id");
CREATE INDEX "affiliates_program_id_status_idx" ON "affiliates"("program_id", "status");

CREATE TABLE "affiliate_codes" (
  "id" UUID NOT NULL,
  "affiliate_id" UUID NOT NULL,
  "program_id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "normalized_code" TEXT NOT NULL,
  "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT false,
  "confirmed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "affiliate_codes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_codes_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_codes_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "affiliate_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "affiliate_codes_affiliate_id_key" ON "affiliate_codes"("affiliate_id");
CREATE UNIQUE INDEX "affiliate_codes_program_id_normalized_code_key" ON "affiliate_codes"("program_id", "normalized_code");
CREATE INDEX "affiliate_codes_program_id_is_confirmed_is_active_idx" ON "affiliate_codes"("program_id", "is_confirmed", "is_active");

CREATE TABLE "affiliate_referrals" (
  "id" UUID NOT NULL,
  "affiliate_id" UUID NOT NULL,
  "code_id" UUID NOT NULL,
  "registration_id" UUID NOT NULL,
  "buyer_user_id" UUID NOT NULL,
  "status" "AffiliateReferralStatus" NOT NULL DEFAULT 'WAITING_PAYMENT',
  "original_amount" BIGINT NOT NULL,
  "discount_amount" BIGINT NOT NULL,
  "final_amount" BIGINT NOT NULL,
  "valid_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "affiliate_referrals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_referrals_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_referrals_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "affiliate_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_referrals_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_referrals_buyer_user_id_fkey" FOREIGN KEY ("buyer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_referrals_amount_check" CHECK ("discount_amount" >= 0 AND "final_amount" >= 0 AND "original_amount" = "discount_amount" + "final_amount")
);
CREATE UNIQUE INDEX "affiliate_referrals_registration_id_key" ON "affiliate_referrals"("registration_id");
CREATE INDEX "affiliate_referrals_affiliate_id_status_created_at_idx" ON "affiliate_referrals"("affiliate_id", "status", "created_at");
CREATE INDEX "affiliate_referrals_code_id_status_idx" ON "affiliate_referrals"("code_id", "status");

CREATE TABLE "affiliate_earning_snapshots" (
  "id" UUID NOT NULL,
  "affiliate_id" UUID NOT NULL,
  "valid_referral_count" INTEGER NOT NULL,
  "fee_amount" BIGINT NOT NULL,
  "bonus_per_referral" BIGINT NOT NULL,
  "bonus_amount" BIGINT NOT NULL,
  "total_amount" BIGINT NOT NULL,
  "config_version" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "affiliate_earning_snapshots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_earning_snapshots_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_earning_snapshots_amount_check" CHECK ("fee_amount" >= 0 AND "bonus_per_referral" >= 0 AND "bonus_amount" >= 0 AND "total_amount" = "fee_amount" + "bonus_amount")
);
CREATE INDEX "affiliate_earning_snapshots_affiliate_id_created_at_idx" ON "affiliate_earning_snapshots"("affiliate_id", "created_at");

CREATE TABLE "affiliate_config_history" (
  "id" UUID NOT NULL,
  "program_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "affiliate_config_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_config_history_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "affiliate_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_config_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "affiliate_config_history_program_id_version_key" ON "affiliate_config_history"("program_id", "version");

CREATE TABLE "affiliate_payouts" (
  "id" UUID NOT NULL,
  "affiliate_id" UUID NOT NULL,
  "status" "AffiliatePayoutStatus" NOT NULL DEFAULT 'REQUESTED',
  "amount" BIGINT NOT NULL,
  "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMPTZ,
  "reviewed_by" UUID,
  "paid_at" TIMESTAMPTZ,
  "payment_note" TEXT,
  "payment_proof_key" TEXT,
  CONSTRAINT "affiliate_payouts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_payouts_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_payouts_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_payouts_amount_check" CHECK ("amount" > 0)
);
CREATE INDEX "affiliate_payouts_status_requested_at_idx" ON "affiliate_payouts"("status", "requested_at");
CREATE INDEX "affiliate_payouts_affiliate_id_status_idx" ON "affiliate_payouts"("affiliate_id", "status");

CREATE TABLE "affiliate_payout_history" (
  "id" UUID NOT NULL,
  "payout_id" UUID NOT NULL,
  "actor_user_id" UUID NOT NULL,
  "from_status" "AffiliatePayoutStatus",
  "to_status" "AffiliatePayoutStatus" NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "affiliate_payout_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "affiliate_payout_history_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "affiliate_payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "affiliate_payout_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "affiliate_payout_history_payout_id_created_at_idx" ON "affiliate_payout_history"("payout_id", "created_at");

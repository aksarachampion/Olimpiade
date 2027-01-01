-- IRT 2PL & Try Out. Hanya menambah kolom/tabel; data lama tetap REGULER + WEIGHTED.

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('REGULER', 'TRY_OUT');

-- CreateEnum
CREATE TYPE "ScoringMethod" AS ENUM ('WEIGHTED', 'IRT_2PL');

-- AlterEnum
ALTER TYPE "PaymentPurpose" ADD VALUE 'EVALUATION_ACCESS';

-- AlterTable
ALTER TABLE "subjects" ADD COLUMN     "tryout_subtest" INTEGER;

-- AlterTable
ALTER TABLE "competitions" ADD COLUMN     "event_type" "EventType" NOT NULL DEFAULT 'REGULER',
ADD COLUMN     "scoring_method" "ScoringMethod" NOT NULL DEFAULT 'WEIGHTED',
ADD COLUMN     "tryout_package_id" UUID;

-- AlterTable
ALTER TABLE "competition_subjects" ADD COLUMN     "duration_seconds" INTEGER;

-- AlterTable
ALTER TABLE "registrations" ADD COLUMN     "tryout_targets" JSONB;

-- AlterTable
ALTER TABLE "exam_sessions" ADD COLUMN     "question_order" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "shown_numbers" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "exam_results" ADD COLUMN     "irt_score" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "ranking_results" ADD COLUMN     "score" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "tryout_packages" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tryout_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tryout_package_questions" (
    "id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "subtest" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "question_id" UUID NOT NULL,

    CONSTRAINT "tryout_package_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "irt_calibration_runs" (
    "id" UUID NOT NULL,
    "competition_subject_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "viable" BOOLEAN NOT NULL,
    "algorithm_version" TEXT NOT NULL,
    "respondents" INTEGER NOT NULL,
    "iterations" INTEGER NOT NULL,
    "converged" BOOLEAN NOT NULL,
    "options" JSONB NOT NULL,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "irt_calibration_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "irt_item_parameters" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "question_number" INTEGER NOT NULL,
    "question_id" UUID NOT NULL,
    "a" DOUBLE PRECISION,
    "b" DOUBLE PRECISION,
    "se_a" DOUBLE PRECISION,
    "se_b" DOUBLE PRECISION,
    "responses" INTEGER NOT NULL,
    "correct" INTEGER NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "irt_item_parameters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "irt_ability_estimates" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "exam_session_id" UUID NOT NULL,
    "theta" DOUBLE PRECISION NOT NULL,
    "se" DOUBLE PRECISION NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "correct" INTEGER NOT NULL,
    "wrong" INTEGER NOT NULL,
    "blank" INTEGER NOT NULL,
    "presented" INTEGER NOT NULL,
    "answered" INTEGER NOT NULL,

    CONSTRAINT "irt_ability_estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tryout_ranking_runs" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "RankingRunStatus" NOT NULL DEFAULT 'DRAFT',
    "participant_count" INTEGER NOT NULL,
    "computed_by" UUID NOT NULL,
    "computed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ,
    "source_run_ids" UUID[],

    CONSTRAINT "tryout_ranking_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tryout_ranking_results" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "is_tied" BOOLEAN NOT NULL DEFAULT false,
    "final_score" DOUBLE PRECISION NOT NULL,
    "subtest_scores" DOUBLE PRECISION[],

    CONSTRAINT "tryout_ranking_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_evaluation_access" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_evaluation_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tryout_packages_name_key" ON "tryout_packages"("name");

-- CreateIndex
CREATE UNIQUE INDEX "tryout_package_questions_package_id_subtest_number_key" ON "tryout_package_questions"("package_id", "subtest", "number");

-- CreateIndex
CREATE UNIQUE INDEX "tryout_package_questions_package_id_question_id_key" ON "tryout_package_questions"("package_id", "question_id");

-- CreateIndex
CREATE UNIQUE INDEX "irt_calibration_runs_competition_subject_id_version_key" ON "irt_calibration_runs"("competition_subject_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "irt_item_parameters_run_id_question_number_key" ON "irt_item_parameters"("run_id", "question_number");

-- CreateIndex
CREATE INDEX "irt_ability_estimates_exam_session_id_idx" ON "irt_ability_estimates"("exam_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "irt_ability_estimates_run_id_exam_session_id_key" ON "irt_ability_estimates"("run_id", "exam_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "tryout_ranking_runs_competition_id_version_key" ON "tryout_ranking_runs"("competition_id", "version");

-- CreateIndex
CREATE INDEX "tryout_ranking_results_run_id_rank_idx" ON "tryout_ranking_results"("run_id", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "tryout_ranking_results_run_id_registration_id_key" ON "tryout_ranking_results"("run_id", "registration_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_evaluation_access_payment_id_key" ON "event_evaluation_access"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_evaluation_access_user_id_competition_id_key" ON "event_evaluation_access"("user_id", "competition_id");

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_tryout_package_id_fkey" FOREIGN KEY ("tryout_package_id") REFERENCES "tryout_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tryout_package_questions" ADD CONSTRAINT "tryout_package_questions_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tryout_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tryout_package_questions" ADD CONSTRAINT "tryout_package_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "irt_calibration_runs" ADD CONSTRAINT "irt_calibration_runs_competition_subject_id_fkey" FOREIGN KEY ("competition_subject_id") REFERENCES "competition_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "irt_item_parameters" ADD CONSTRAINT "irt_item_parameters_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "irt_calibration_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "irt_ability_estimates" ADD CONSTRAINT "irt_ability_estimates_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "irt_calibration_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "irt_ability_estimates" ADD CONSTRAINT "irt_ability_estimates_exam_session_id_fkey" FOREIGN KEY ("exam_session_id") REFERENCES "exam_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tryout_ranking_runs" ADD CONSTRAINT "tryout_ranking_runs_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tryout_ranking_results" ADD CONSTRAINT "tryout_ranking_results_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "tryout_ranking_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tryout_ranking_results" ADD CONSTRAINT "tryout_ranking_results_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_evaluation_access" ADD CONSTRAINT "event_evaluation_access_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_evaluation_access" ADD CONSTRAINT "event_evaluation_access_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Try Out wajib IRT 2PL.
ALTER TABLE "competitions" ADD CONSTRAINT "ck_competitions_tryout_irt" CHECK ("event_type" <> 'TRY_OUT' OR "scoring_method" = 'IRT_2PL');

-- Tagihan akses evaluasi tidak membawa mapel tambahan. Dibandingkan sebagai teks karena nilai enum
-- baru belum boleh dipakai di transaksi yang sama dengan ALTER TYPE.
ALTER TABLE "payments" DROP CONSTRAINT "ck_payments_addon_subjects";
ALTER TABLE "payments"
  ADD CONSTRAINT "ck_payments_addon_subjects" CHECK (
    ("purpose" = 'REGISTRATION' AND cardinality("addon_subject_ids") = 0)
    OR ("purpose" = 'SUBJECT_ADDON' AND cardinality("addon_subject_ids") > 0)
    OR ("purpose"::text = 'EVALUATION_ACCESS' AND cardinality("addon_subject_ids") = 0)
  );

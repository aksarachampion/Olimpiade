-- Big Reward & Main Reward: pengaturan memakai leaderboard_prizes, pemenang punya tabel sendiri.
ALTER TYPE "LeaderboardPrizeKind" ADD VALUE 'BIG';
ALTER TYPE "LeaderboardPrizeKind" ADD VALUE 'MAIN';

-- Nilai enum baru belum boleh dipakai di transaksi yang sama, jadi constraint hanya menyebut LOYALTY
-- (atau membandingkan sebagai teks).
ALTER TABLE "leaderboard_prizes" DROP CONSTRAINT "leaderboard_prizes_period_check";
ALTER TABLE "leaderboard_prizes"
ADD COLUMN "minimum_wins" INTEGER NOT NULL DEFAULT 1,
ADD CONSTRAINT "leaderboard_prizes_period_check" CHECK (
  ("kind" = 'LOYALTY') = ("period_month" IS NOT NULL)
  AND ("period_month" IS NULL OR "period_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
),
ADD CONSTRAINT "leaderboard_prizes_minimum_wins_check" CHECK ("minimum_wins" > 0),
ADD CONSTRAINT "leaderboard_prizes_main_level_check" CHECK ("kind"::text <> 'MAIN' OR "education_level_id" IS NOT NULL);

CREATE TYPE "RewardWinnerStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'REVERTED');

CREATE TABLE "reward_winners" (
  "id" UUID NOT NULL,
  "prize_id" UUID NOT NULL,
  "slot_key" TEXT NOT NULL,
  "competition_id" UUID NOT NULL,
  "education_level_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "status" "RewardWinnerStatus" NOT NULL DEFAULT 'DRAFT',
  "display_name" TEXT NOT NULL,
  "display_school" TEXT NOT NULL,
  "achievement" TEXT,
  "prize_name" TEXT NOT NULL,
  "prize_image_key" TEXT,
  "confirmed_at" TIMESTAMPTZ NOT NULL,
  "confirmed_by" UUID NOT NULL,
  "published_at" TIMESTAMPTZ,
  "published_by" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "reward_winners_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reward_winners_prize_id_fkey" FOREIGN KEY ("prize_id") REFERENCES "leaderboard_prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_winners_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_winners_education_level_id_fkey" FOREIGN KEY ("education_level_id") REFERENCES "education_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_winners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_winners_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_winners_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "reward_winners_slot_key_key" ON "reward_winners"("slot_key");
CREATE INDEX "reward_winners_status_published_at_idx" ON "reward_winners"("status", "published_at" DESC);
CREATE INDEX "reward_winners_competition_id_education_level_id_idx" ON "reward_winners"("competition_id", "education_level_id");

CREATE TABLE "reward_winner_subjects" (
  "reward_winner_id" UUID NOT NULL,
  "competition_subject_id" UUID NOT NULL,
  "participant_count" INTEGER NOT NULL,
  CONSTRAINT "reward_winner_subjects_pkey" PRIMARY KEY ("reward_winner_id", "competition_subject_id"),
  CONSTRAINT "reward_winner_subjects_reward_winner_id_fkey" FOREIGN KEY ("reward_winner_id") REFERENCES "reward_winners"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "reward_winner_subjects_competition_subject_id_fkey" FOREIGN KEY ("competition_subject_id") REFERENCES "competition_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "reward_winner_subjects_competition_subject_id_idx" ON "reward_winner_subjects"("competition_subject_id");

CREATE TABLE "reward_winner_histories" (
  "id" BIGSERIAL NOT NULL,
  "reward_winner_id" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "from_status" "RewardWinnerStatus",
  "to_status" "RewardWinnerStatus" NOT NULL,
  "actor_id" UUID NOT NULL,
  "detail" JSONB NOT NULL,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reward_winner_histories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reward_winner_histories_reward_winner_id_fkey" FOREIGN KEY ("reward_winner_id") REFERENCES "reward_winners"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_winner_histories_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "reward_winner_histories_reward_winner_id_created_at_idx" ON "reward_winner_histories"("reward_winner_id", "created_at");

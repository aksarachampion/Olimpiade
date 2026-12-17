CREATE TYPE "LeaderboardStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SUPERSEDED', 'INACTIVE');
CREATE TYPE "LeaderboardRankingMode" AS ENUM ('SCORE', 'LOYALTY');
CREATE TYPE "LeaderboardParticipantCategory" AS ENUM ('ALL', 'VIP', 'FREE');
CREATE TYPE "LeaderboardPrizeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

CREATE TABLE "leaderboard_configs" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "status" "LeaderboardStatus" NOT NULL DEFAULT 'DRAFT',
  "ranking_mode" "LeaderboardRankingMode" NOT NULL DEFAULT 'SCORE',
  "participant_category" "LeaderboardParticipantCategory" NOT NULL DEFAULT 'ALL',
  "competition_id" UUID,
  "education_level_id" UUID,
  "subject_id" UUID,
  "columns" JSONB NOT NULL DEFAULT '[]',
  "column_order" JSONB NOT NULL DEFAULT '[]',
  "rank_order" TEXT NOT NULL DEFAULT 'DESC',
  "min_loyalty_points" INTEGER NOT NULL DEFAULT 0,
  "min_score_points" INTEGER NOT NULL DEFAULT 0,
  "published_at" TIMESTAMPTZ,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "leaderboard_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "leaderboard_configs_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_configs_education_level_id_fkey" FOREIGN KEY ("education_level_id") REFERENCES "education_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_configs_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_configs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_configs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "leaderboard_configs_status_published_at_idx"
ON "leaderboard_configs"("status", "published_at" DESC);
CREATE INDEX "leaderboard_configs_competition_education_subject_idx"
ON "leaderboard_configs"("competition_id", "education_level_id", "subject_id");

CREATE TABLE "leaderboard_prizes" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "image_key" TEXT,
  "tier" INTEGER NOT NULL,
  "minimum_participants" INTEGER NOT NULL,
  "status" "LeaderboardPrizeStatus" NOT NULL DEFAULT 'ACTIVE',
  "competition_id" UUID,
  "education_level_id" UUID,
  "subject_id" UUID,
  "winner_user_id" UUID,
  "winner_assigned_at" TIMESTAMPTZ,
  "winner_assigned_by" UUID,
  "winner_note" TEXT,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "leaderboard_prizes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "leaderboard_prizes_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_prizes_education_level_id_fkey" FOREIGN KEY ("education_level_id") REFERENCES "education_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_prizes_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_prizes_winner_user_id_fkey" FOREIGN KEY ("winner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_prizes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_prizes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "leaderboard_prizes_tier_check" CHECK ("tier" IN (1, 2, 3)),
  CONSTRAINT "leaderboard_prizes_minimum_check" CHECK ("minimum_participants" > 0)
);

CREATE UNIQUE INDEX "leaderboard_prizes_tier_competition_level_subject_key"
ON "leaderboard_prizes"("tier", "competition_id", "education_level_id", "subject_id");
CREATE INDEX "leaderboard_prizes_status_tier_idx"
ON "leaderboard_prizes"("status", "tier");

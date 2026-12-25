-- Hadiah poin loyalti bulanan (satu per bulan) di samping hadiah utama per mapel.
CREATE TYPE "LeaderboardPrizeKind" AS ENUM ('SUBJECT', 'LOYALTY');

ALTER TABLE "leaderboard_prizes"
ADD COLUMN "kind" "LeaderboardPrizeKind" NOT NULL DEFAULT 'SUBJECT',
ADD COLUMN "period_month" TEXT,
ADD CONSTRAINT "leaderboard_prizes_period_check" CHECK (
  ("kind" = 'SUBJECT' AND "period_month" IS NULL)
  OR ("kind" = 'LOYALTY' AND "period_month" IS NOT NULL AND "period_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

CREATE UNIQUE INDEX "leaderboard_prizes_period_month_key" ON "leaderboard_prizes"("period_month");

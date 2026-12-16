CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');

ALTER TABLE "participant_profiles"
ADD COLUMN "gender" "Gender";

ALTER TABLE "competitions"
ADD COLUMN "group_link" TEXT;

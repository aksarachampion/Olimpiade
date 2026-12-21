-- Jenjang tambahan: daftar jenjang profil yang boleh mengikuti mapel jenjang ini.
ALTER TABLE "education_levels"
ADD COLUMN "eligible_level_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Kunci pembahasan soal (peserta Gratis) dan catatan akses pembahasan per pendaftaran-mapel.
CREATE TABLE "pembahasan_keys" (
  "id" UUID NOT NULL,
  "competition_id" UUID NOT NULL,
  "competition_subject_id" UUID,
  "code" TEXT NOT NULL,
  "label" TEXT,
  "max_uses" INTEGER NOT NULL DEFAULT 1,
  "used_count" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "expires_at" TIMESTAMPTZ,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "pembahasan_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pembahasan_keys_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "pembahasan_keys_competition_subject_id_fkey" FOREIGN KEY ("competition_subject_id") REFERENCES "competition_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "pembahasan_keys_code_key" ON "pembahasan_keys"("code");
CREATE INDEX "pembahasan_keys_competition_id_is_active_idx" ON "pembahasan_keys"("competition_id", "is_active");

CREATE TABLE "pembahasan_unlocks" (
  "id" UUID NOT NULL,
  "registration_id" UUID NOT NULL,
  "competition_subject_id" UUID NOT NULL,
  "key_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pembahasan_unlocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pembahasan_unlocks_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "pembahasan_unlocks_competition_subject_id_fkey" FOREIGN KEY ("competition_subject_id") REFERENCES "competition_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "pembahasan_unlocks_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "pembahasan_keys"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "pembahasan_unlocks_registration_id_competition_subject_id_key" ON "pembahasan_unlocks"("registration_id", "competition_subject_id");
CREATE INDEX "pembahasan_unlocks_key_id_idx" ON "pembahasan_unlocks"("key_id");

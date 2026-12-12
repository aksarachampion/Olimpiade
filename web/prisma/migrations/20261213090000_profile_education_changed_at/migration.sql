-- Waktu perubahan jenjang/kelas terakhir oleh peserta (batas perubahan 3 bulan).
-- Aditif dan nullable: data profil yang ada tidak berubah.
ALTER TABLE "participant_profiles" ADD COLUMN IF NOT EXISTS "education_changed_at" TIMESTAMPTZ;

-- Peserta boleh mulai ujian kapan saja selama jendela event masih berjalan
-- (sebelumnya batas mulai hanya 15 menit setelah waktu mulai).
UPDATE "competition_subjects"
SET "start_close_at" = "window_end_at" - INTERVAL '1 minute'
WHERE "start_close_at" < "window_end_at" - INTERVAL '1 minute'
  AND "window_end_at" > NOW();

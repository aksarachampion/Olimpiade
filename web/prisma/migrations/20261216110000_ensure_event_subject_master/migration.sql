-- Ensure all four event levels exist and fill only missing official subjects.
-- Existing active/inactive status and all event history remain untouched.
INSERT INTO education_levels (id, code, name, sort_order, is_active, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'SD', 'SD/MI', 1, true, now(), now()),
  (gen_random_uuid(), 'SMP', 'SMP/MTs', 2, true, now(), now()),
  (gen_random_uuid(), 'SMA', 'SMA/MA/SMK', 3, true, now(), now()),
  (gen_random_uuid(), 'UNIVERSITAS', 'Universitas', 4, true, now(), now())
ON CONFLICT (code) DO NOTHING;

WITH desired(level_code, code, name, sort_order) AS (
  VALUES
    ('SD', 'AC-SD-BIN', 'Bahasa Indonesia', 1),
    ('SD', 'AC-SD-BIG', 'Bahasa Inggris', 2),
    ('SD', 'AC-SD-IPA', 'IPA', 3),
    ('SD', 'AC-SD-IPS', 'IPS', 4),
    ('SD', 'AC-SD-MAT', 'Matematika', 5),
    ('SD', 'AC-SD-PPC', 'Pendidikan Pancasila', 6),
    ('SMP', 'AC-SMP-BIN', 'Bahasa Indonesia', 1),
    ('SMP', 'AC-SMP-BIG', 'Bahasa Inggris', 2),
    ('SMP', 'AC-SMP-IPA', 'IPA', 3),
    ('SMP', 'AC-SMP-IPS', 'IPS', 4),
    ('SMP', 'AC-SMP-MAT', 'Matematika', 5),
    ('SMP', 'AC-SMP-PPC', 'Pendidikan Pancasila', 6),
    ('SMA', 'AC-SMA-BIN', 'Bahasa Indonesia', 1),
    ('SMA', 'AC-SMA-BIG', 'Bahasa Inggris', 2),
    ('SMA', 'AC-SMA-FIS', 'Fisika', 3),
    ('SMA', 'AC-SMA-KIM', 'Kimia', 4),
    ('SMA', 'AC-SMA-BIO', 'Biologi', 5),
    ('SMA', 'AC-SMA-EKO', 'Ekonomi', 6),
    ('SMA', 'AC-SMA-SOS', 'Sosiologi', 7),
    ('SMA', 'AC-SMA-SEJ', 'Sejarah', 8),
    ('SMA', 'AC-SMA-GEO', 'Geografi', 9),
    ('SMA', 'AC-SMA-MAT', 'Matematika', 10),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-BIN', 'Bahasa Indonesia', 1),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-BIG', 'Bahasa Inggris', 2),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-FIS', 'Fisika', 3),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-KIM', 'Kimia', 4),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-BIO', 'Biologi', 5),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-EKO', 'Ekonomi', 6),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-SOS', 'Sosiologi', 7),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-SEJ', 'Sejarah', 8),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-GEO', 'Geografi', 9),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-PSK', 'Penalaran Skolastik', 10),
    ('UNIVERSITAS', 'AC-UNIVERSITAS-MAT', 'Matematika', 11)
)
INSERT INTO subjects (id, education_level_id, code, name, sort_order, is_active, created_at, updated_at)
SELECT gen_random_uuid(), el.id, d.code, d.name, d.sort_order, true, now(), now()
FROM desired d
JOIN education_levels el ON el.code = d.level_code
WHERE NOT EXISTS (
  SELECT 1
  FROM subjects s
  WHERE s.education_level_id = el.id AND s.name = d.name
)
ON CONFLICT (education_level_id, code) DO NOTHING;

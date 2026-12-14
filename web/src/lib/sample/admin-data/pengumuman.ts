// DATA CONTOH panel admin — Announcement Management (UI-ADM-17, M-13).
// Belum terhubung ke backend (API-NTF-04). Waktu acuan demo: 10 Des 2026.

export const DEMO_NOW = "2026-12-10T09:00:00+07:00";

export type Audience = "PUBLIC" | "ALL_PARTICIPANTS" | "EVENT_PARTICIPANTS";
export const audienceLabel: Record<Audience, string> = {
  PUBLIC: "Publik (website)",
  ALL_PARTICIPANTS: "Semua peserta",
  EVENT_PARTICIPANTS: "Peserta event",
};

export type JenjangKey = "SD/MI" | "SMP/MTs" | "SMA/SMK" | "Perguruan Tinggi";
export const jenjangList: JenjangKey[] = ["SD/MI", "SMP/MTs", "SMA/SMK", "Perguruan Tinggi"];

export type AdminEventOption = { id: string; name: string; status: string };
export const adminEventOptions: AdminEventOption[] = [
  { id: "evt-des26", name: "Aksara Champion Desember 2026", status: "REGISTRATION_OPEN" },
  { id: "evt-jul26", name: "Aksara Champion Juli 2026", status: "COMPLETED" },
  { id: "evt-mar27", name: "Aksara Champion Maret 2027", status: "DRAFT" },
];
export const eventName = (id: string | null) =>
  adminEventOptions.find((e) => e.id === id)?.name ?? "—";

/** DRAFT, SCHEDULED (DRAFT + publish_at di masa depan), PUBLISHED, ARCHIVED (ditarik). */
export type AnnouncementStatus = "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
export type AnnouncementCategory = "Jadwal" | "Panduan" | "Pembayaran" | "Hasil" | "Merchandise" | "Loyalti" | "Umum";
export const announcementCategories: AnnouncementCategory[] = ["Jadwal", "Panduan", "Pembayaran", "Hasil", "Merchandise", "Loyalti", "Umum"];

export type AdminAnnouncement = {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  audience: Audience;
  eventId: string | null;
  /** Kosong = semua jenjang. */
  jenjang: JenjangKey[];
  pinned: boolean;
  status: AnnouncementStatus;
  publishAt: string | null;
  author: string;
  views: number;
  updatedAt: string;
};

type Seed = [string, AnnouncementCategory, Audience, string | null, JenjangKey[], boolean, AnnouncementStatus, string | null, string, number, string];

const seeds: Seed[] = [
  ["Jadwal ujian 27–29 Desember 2026 resmi dirilis", "Jadwal", "EVENT_PARTICIPANTS", "evt-des26", [], true, "PUBLISHED", "2026-12-01T09:00:00+07:00", "Ujian daring Aksara Champion Desember 2026 berlangsung 27–29 Desember 2026. Setiap mapel terdiri dari 30 soal. Silakan cek jadwal per mapel di menu Kompetisi Saya dan pastikan perangkat sudah diuji sebelum hari H.", 4820, "Dewi Anggraini"],
  ["Pendaftaran Aksara Champion Desember 2026 dibuka", "Umum", "PUBLIC", "evt-des26", [], true, "PUBLISHED", "2026-11-01T08:00:00+07:00", "Pendaftaran gratis dengan syarat yang ditinjau panitia, atau pilih VIP Rp30.000 via QRIS untuk proses instan. Pilih hingga 5 mapel sesuai jenjang: SD/MI, SMP/MTs, SMA/SMK, dan Perguruan Tinggi.", 12940, "Dewi Anggraini"],
  ["Batas akhir pembayaran VIP 20 Desember 2026", "Pembayaran", "EVENT_PARTICIPANTS", "evt-des26", [], false, "PUBLISHED", "2026-12-05T10:00:00+07:00", "Tagihan VIP Rp30.000 via QRIS berlaku 24 jam sejak dibuat. Pembayaran terakhir diterima 20 Desember 2026 pukul 23.59 WIB. Tagihan kedaluwarsa dapat dibuat ulang dari halaman Pembayaran.", 3105, "Rizky Maulana"],
  ["Panduan teknis ujian daring (wajib dibaca)", "Panduan", "EVENT_PARTICIPANTS", "evt-des26", [], true, "PUBLISHED", "2026-12-06T13:00:00+07:00", "Gunakan peramban Chrome/Edge terbaru, koneksi stabil, dan jangan berpindah tab selama ujian. Jawaban tersimpan otomatis. Bila koneksi terputus, buka kembali halaman ujian; waktu tetap berjalan di server.", 2988, "Sri Wahyuni"],
  ["Tips belajar Matematika untuk SD/MI", "Panduan", "EVENT_PARTICIPANTS", "evt-des26", ["SD/MI"], false, "PUBLISHED", "2026-12-07T15:00:00+07:00", "Fokus pada operasi hitung campuran, pecahan, dan soal cerita. Latih 10 soal per hari dan catat kesalahan yang berulang.", 860, "Sri Wahyuni"],
  ["Tips belajar Sains untuk SMP/MTs", "Panduan", "EVENT_PARTICIPANTS", "evt-des26", ["SMP/MTs"], false, "PUBLISHED", "2026-12-08T15:00:00+07:00", "Perkuat konsep gaya, energi, dan sistem organ. Kerjakan soal analisis grafik karena sering muncul pada paket 30 soal.", 742, "Sri Wahyuni"],
  ["Simulasi ujian (tryout) 20 Desember 2026", "Jadwal", "EVENT_PARTICIPANTS", "evt-des26", [], false, "SCHEDULED", "2026-12-12T08:00:00+07:00", "Tryout terbuka untuk seluruh peserta ACTIVE pada 20 Desember 2026 pukul 19.00–20.00 WIB. Nilai tryout tidak memengaruhi ranking.", 0, "Rizky Maulana"],
  ["Pengingat H-1 ujian hari pertama", "Jadwal", "EVENT_PARTICIPANTS", "evt-des26", [], false, "SCHEDULED", "2026-12-26T08:00:00+07:00", "Besok ujian hari pertama dimulai. Pastikan akun dapat login, perangkat terisi daya, dan Anda sudah membaca panduan teknis.", 0, "Dewi Anggraini"],
  ["Pengumuman hasil Aksara Champion Desember 2026", "Hasil", "EVENT_PARTICIPANTS", "evt-des26", [], false, "DRAFT", "2027-01-08T10:00:00+07:00", "Hasil dan peringkat per mapel dapat dilihat di menu Hasil. Sertifikat tersedia untuk diunduh setelah hasil dipublikasikan.", 0, "Dewi Anggraini"],
  ["Merchandise edisi Desember sudah tersedia", "Merchandise", "ALL_PARTICIPANTS", null, [], false, "PUBLISHED", "2026-12-03T12:00:00+07:00", "Medali, sertifikat cetak, dan bundel juara kini tersedia. Checkout dan pembayaran dilakukan di Orderonline.id.", 2210, "Rizky Maulana"],
  ["Leaderboard poin loyalti November", "Loyalti", "ALL_PARTICIPANTS", null, [], false, "PUBLISHED", "2026-12-02T18:00:00+07:00", "Selamat kepada 10 besar poin loyalti bulan November! Pemenang akan dihubungi panitia melalui WhatsApp.", 1876, "Sri Wahyuni"],
  ["Perubahan jadwal mapel Bahasa Inggris SMA/SMK", "Jadwal", "EVENT_PARTICIPANTS", "evt-des26", ["SMA/SMK"], false, "PUBLISHED", "2026-12-09T11:00:00+07:00", "Mapel Bahasa Inggris SMA/SMK dipindah ke 28 Desember 2026 pukul 13.00 WIB. Jadwal mapel lain tidak berubah.", 1120, "Dewi Anggraini"],
  ["Persyaratan pendaftaran gratis: unggah bukti follow & share", "Panduan", "PUBLIC", "evt-des26", [], false, "PUBLISHED", "2026-11-02T09:00:00+07:00", "Peserta jalur gratis wajib mengunggah bukti syarat. Panitia meninjau maksimal 2×24 jam. Bila ditolak, Anda dapat mengunggah ulang.", 6430, "Rizky Maulana"],
  ["Kategori Perguruan Tinggi kini tersedia", "Umum", "PUBLIC", "evt-des26", ["Perguruan Tinggi"], false, "PUBLISHED", "2026-11-12T10:00:00+07:00", "Mahasiswa aktif D3/S1 dapat mengikuti mapel Kalkulus, Statistika, dan Pengetahuan Umum.", 2390, "Dewi Anggraini"],
  ["Maintenance sistem 14 Desember 2026 dini hari", "Umum", "ALL_PARTICIPANTS", null, [], false, "SCHEDULED", "2026-12-13T12:00:00+07:00", "Platform tidak dapat diakses pada 14 Desember 2026 pukul 00.00–03.00 WIB untuk peningkatan kapasitas server.", 0, "Sri Wahyuni"],
  ["Sertifikat Juli 2026 dapat diunduh ulang", "Hasil", "EVENT_PARTICIPANTS", "evt-jul26", [], false, "PUBLISHED", "2026-08-15T09:00:00+07:00", "Sertifikat Aksara Champion Juli 2026 dapat diunduh ulang melalui menu Sertifikat hingga 31 Desember 2026.", 3540, "Dewi Anggraini"],
  ["Hasil Aksara Champion Juli 2026", "Hasil", "EVENT_PARTICIPANTS", "evt-jul26", [], false, "ARCHIVED", "2026-08-10T10:00:00+07:00", "Hasil dan peringkat Juli 2026 telah dipublikasikan.", 8210, "Dewi Anggraini"],
  ["Jadwal ujian Juli 2026", "Jadwal", "EVENT_PARTICIPANTS", "evt-jul26", [], false, "ARCHIVED", "2026-07-01T09:00:00+07:00", "Ujian Juli 2026 berlangsung 25–27 Juli 2026.", 6120, "Rizky Maulana"],
  ["Promo early bird merchandise Juli", "Merchandise", "ALL_PARTICIPANTS", null, [], false, "ARCHIVED", "2026-07-05T12:00:00+07:00", "Diskon 15% di Orderonline.id hingga 10 Juli 2026.", 1540, "Rizky Maulana"],
  ["Teaser Aksara Champion Maret 2027", "Umum", "PUBLIC", "evt-mar27", [], false, "DRAFT", null, "Bersiap untuk edisi Maret 2027! Mapel baru dan kategori jenjang yang lebih lengkap akan segera diumumkan.", 0, "Dewi Anggraini"],
  ["Cara membaca hasil dan peringkat", "Panduan", "EVENT_PARTICIPANTS", "evt-des26", [], false, "DRAFT", null, "Skor per mapel dihitung dari 30 soal. Peringkat dihitung per event-mapel dan jenjang.", 0, "Sri Wahyuni"],
  ["Tips belajar Fisika untuk SMA/SMK", "Panduan", "EVENT_PARTICIPANTS", "evt-des26", ["SMA/SMK"], false, "SCHEDULED", "2026-12-15T15:00:00+07:00", "Kuasai kinematika, dinamika, dan listrik dasar. Biasakan menuliskan diketahui-ditanya sebelum menghitung.", 0, "Sri Wahyuni"],
  ["Ucapan selamat Hari Ibu", "Umum", "PUBLIC", null, [], false, "SCHEDULED", "2026-12-22T07:00:00+07:00", "Selamat Hari Ibu untuk seluruh ibu hebat yang mendampingi putra-putrinya belajar.", 0, "Rizky Maulana"],
  ["Poin loyalti: aturan perolehan segera diumumkan", "Loyalti", "ALL_PARTICIPANTS", null, [], false, "DRAFT", null, "Panitia sedang memfinalkan aturan perolehan poin loyalti. Pantau terus pengumuman ini.", 0, "Sri Wahyuni"],
  ["Verifikasi email sebelum mendaftar event", "Panduan", "PUBLIC", null, [], false, "PUBLISHED", "2026-10-28T09:00:00+07:00", "Akun yang belum memverifikasi email tidak dapat memilih event. Cek folder spam bila email verifikasi tidak masuk.", 5320, "Dewi Anggraini"],
  ["Tips belajar Bahasa Indonesia SMP/MTs", "Panduan", "EVENT_PARTICIPANTS", "evt-des26", ["SMP/MTs"], false, "PUBLISHED", "2026-12-04T15:00:00+07:00", "Latih membaca teks eksposisi dan menentukan gagasan utama. Perhatikan penggunaan kata baku.", 655, "Sri Wahyuni"],
  ["Lomba poster Hari Guru: pemenang", "Loyalti", "ALL_PARTICIPANTS", null, [], false, "ARCHIVED", "2026-11-27T10:00:00+07:00", "Selamat kepada pemenang lomba poster Hari Guru. Poin bonus telah ditambahkan.", 2045, "Rizky Maulana"],
  ["Kontak panitia selama ujian", "Umum", "EVENT_PARTICIPANTS", "evt-des26", [], false, "SCHEDULED", "2026-12-24T09:00:00+07:00", "Selama 27–29 Desember 2026, panitia siaga di halaman Bantuan pukul 07.00–21.00 WIB.", 0, "Dewi Anggraini"],
];

export const adminAnnouncements: AdminAnnouncement[] = seeds.map(
  ([title, category, audience, eventId, jenjang, pinned, status, publishAt, body, views, author], i) => ({
    id: `ann-${String(i + 1).padStart(3, "0")}`,
    title,
    body,
    category,
    audience,
    eventId,
    jenjang,
    pinned,
    status,
    publishAt,
    author,
    views,
    updatedAt: publishAt && publishAt < DEMO_NOW ? publishAt : `2026-12-0${1 + (i % 9)}T${String(9 + (i % 9)).padStart(2, "0")}:00:00+07:00`,
  }),
);

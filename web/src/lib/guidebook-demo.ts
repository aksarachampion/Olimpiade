/**
 * Satu lokasi konten buku panduan demo. Saat PDF resmi tersedia, ganti `source`
 * ke file PDF final atau perbarui daftar halaman di sini.
 */
export const GUIDEBOOK_CONFIG = {
  version: "demo-2026-12",
  title: "Buku Panduan Aksara Champion",
  source: "generated-demo",
  pages: [
    { title: "Pengantar", lines: ["Selamat datang di Aksara Champion.", "Panduan demo ini membantu peserta memahami alur kompetisi, aturan peserta, pemilihan mata pelajaran, dan jalur pendaftaran.", "Periksa halaman Event untuk jadwal dan pengumuman terbaru dari panitia."] },
    { title: "Informasi Kompetisi", lines: ["Aksara Champion merupakan kompetisi akademik daring untuk peserta dari berbagai jenjang pendidikan.", "Jadwal, mata pelajaran, durasi, dan ketentuan ujian mengikuti informasi yang ditampilkan pada akun peserta dan pengumuman resmi panitia.", "Simpan bukti pendaftaran dan pantau status melalui menu Event atau Kompetisi Saya."] },
    { title: "Ketentuan Peserta", lines: ["Gunakan satu akun milik sendiri dan lengkapi profil dengan data yang benar.", "Pilih mata pelajaran yang tersedia untuk jenjang pendidikan pada profil.", "Jaga kerahasiaan kata sandi dan jangan membagikan akses akun.", "Ikuti instruksi ujian, jadwal, serta tata tertib yang diumumkan panitia."] },
    { title: "Panduan Pendaftaran", lines: ["1. Masuk ke akun peserta dan buka halaman Event.", "2. Baca buku panduan sampai halaman terakhir, lalu setujui kebijakan pendaftaran.", "3. Pilih mata pelajaran dan jalur Gratis atau VIP yang tersedia.", "4. Jalur Gratis mengharuskan seluruh bukti yang diminta diunggah untuk ditinjau panitia.", "5. Jalur VIP memerlukan pembayaran QRIS dan konfirmasi provider atau verifikasi panitia sebelum aktif."] },
    { title: "Memilih Mata Pelajaran", lines: ["Daftar mata pelajaran yang tersedia mengikuti jenjang peserta dan konfigurasi event.", "Pilih minimal satu mata pelajaran. Jumlah maksimal mengikuti batas pada halaman pendaftaran.", "Lima mata pelajaran pertama termasuk dalam batas dasar harga. Mapel tambahan dikenai biaya sesuai konfigurasi harga.", "Periksa kembali daftar mapel dan ringkasan biaya sebelum mengirim pendaftaran."] },
    { title: "Jalur Gratis dan VIP", lines: ["Jalur Gratis: 1 sampai 5 mata pelajaran bernilai Rp0. Setiap mapel tambahan di atas lima bernilai Rp10.000 sesuai alur penambahan yang tersedia.", "Jalur VIP: paket dasar Rp30.000 mencakup lima mata pelajaran pertama.", "Setiap mata pelajaran VIP di atas lima dikenai tambahan Rp10.000.", "Contoh: VIP 6 mapel Rp40.000, VIP 7 mapel Rp50.000, dan VIP 10 mapel Rp80.000.", "Pembayaran belum dianggap lunas hanya karena QR tampil atau bukti berhasil diunggah. Tunggu status terverifikasi.", "DOKUMEN DEMO — ganti dengan buku panduan resmi yang disahkan panitia."] },
  ],
} as const;

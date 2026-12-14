/**
 * Konfigurasi halaman legal publik (Syarat & Ketentuan, Kebijakan Privasi).
 *
 * LEGAL_DRAFT_NOTICE: selama isi halaman legal masih draf, teks ini tampil sebagai
 * peringatan di bagian atas kedua halaman. Setelah panitia meninjau dan mengisi semua
 * placeholder bertanda [..], ubah nilainya menjadi `null` untuk menghapus peringatan.
 */
export const LEGAL_DRAFT_NOTICE: string | null = "Draf — wajib ditinjau panitia sebelum dipublikasikan";

/** Tanggal berlaku dokumen legal. Ganti placeholder dengan tanggal resmi saat dipublikasikan. */
export const LEGAL_EFFECTIVE_DATE = "[Tanggal berlaku]";

export const LEGAL_PATHS = {
  terms: "/syarat-ketentuan",
  privacy: "/kebijakan-privasi",
} as const;

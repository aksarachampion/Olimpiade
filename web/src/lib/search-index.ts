import { pesertaNavFlat } from "./navigation";

// Indeks pencarian statis (menu + pintasan umum). Tanpa data contoh: nama event, mapel, dan jadwal
// asli ada di halaman masing-masing (data contoh sebelumnya menampilkan jadwal yang tidak sesuai).
export type SearchItem = { label: string; hint: string; href: string };

export const searchIndex: SearchItem[] = [
  ...pesertaNavFlat.map((n) => ({ label: n.label, hint: "Menu", href: n.href })),
  { label: "Event yang sedang dibuka", hint: "Event", href: "/event" },
  { label: "Pendaftaran event", hint: "Event", href: "/event/daftar" },
  { label: "Buku panduan event", hint: "Event", href: "/event" },
  { label: "Aturan & panduan ujian", hint: "Kompetisi Saya", href: "/kompetisi#panduan" },
  { label: "Unduh sertifikat", hint: "Hasil", href: "/sertifikat" },
  { label: "Jadwal ujian & mapel saya", hint: "Kompetisi Saya · mapel", href: "/kompetisi" },
  { label: "Bayar tagihan / unggah bukti", hint: "Pembayaran · QRIS", href: "/pembayaran" },
];

export function searchItems(query: string, limit = 6) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return searchIndex
    .filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q))
    .slice(0, limit);
}

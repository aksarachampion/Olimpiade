import { pesertaNavFlat } from "./navigation";
import { mySubjects } from "./sample-data";

// DEMO: indeks pencarian statis (menu + mapel). Produksi: pencarian lewat API.
export type SearchItem = { label: string; hint: string; href: string };

export const searchIndex: SearchItem[] = [
  ...pesertaNavFlat.map((n) => ({ label: n.label, hint: "Menu", href: n.href })),
  { label: "Aksara Champion Desember 2026", hint: "Event", href: "/event" },
  { label: "Pendaftaran event", hint: "Event", href: "/event/daftar" },
  { label: "Buku panduan event", hint: "Event", href: "/event" },
  { label: "Aturan & panduan ujian", hint: "Kompetisi Saya", href: "/kompetisi#panduan" },
  { label: "Unduh sertifikat", hint: "Hasil", href: "/sertifikat" },
  ...mySubjects.map((s) => ({ label: s.name, hint: `Mapel · ${s.when}`, href: "/kompetisi" })),
];

export function searchItems(query: string, limit = 6) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return searchIndex
    .filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q))
    .slice(0, limit);
}

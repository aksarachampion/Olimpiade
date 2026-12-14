import type { BadgeTone } from "@/components/ui/primitives";

/** Label & warna audiens pengumuman (enum AnnouncementAudience). */
export const AUDIENCE_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  PUBLIC: { label: "Umum", tone: "blue" },
  PARTICIPANTS: { label: "Semua peserta", tone: "navy" },
  REGISTERED_IN_COMPETITION: { label: "Peserta event", tone: "green" },
};

export const audienceOf = (audience: string) => AUDIENCE_LABEL[audience] ?? AUDIENCE_LABEL.PUBLIC!;

/** Tanggal terbit dalam WIB; diformat di server agar teks identik saat hidrasi. */
export function formatAnnouncementDate(d: Date | null) {
  if (!d) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

/** Buang penanda markdown sederhana agar ringkasan tampil sebagai teks biasa. */
function plain(text: string) {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\[(.+?)\]\((.+?)\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ringkasan: paragraf pertama, maksimal ~220 karakter. */
export function summarize(body: string, max = 220) {
  const first = body.split(/\r?\n\s*\r?\n/).find((p) => p.trim()) ?? "";
  const text = plain(first);
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export type BodyBlock = { kind: "p"; text: string } | { kind: "h"; text: string } | { kind: "ul"; items: string[] };

/**
 * Isi pengumuman disimpan sebagai teks biasa/markdown ringan. Dipecah menjadi
 * paragraf, judul (#), dan daftar (- / *). Tidak pernah dirender sebagai HTML mentah.
 */
export function parseBody(body: string): BodyBlock[] {
  const blocks: BodyBlock[] = [];
  for (const chunk of body.split(/\r?\n\s*\r?\n/)) {
    const lines = chunk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let para: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (para.length) blocks.push({ kind: "p", text: para.join(" ").replace(/\*\*(.+?)\*\*/g, "$1") });
      if (list.length) blocks.push({ kind: "ul", items: list });
      para = [];
      list = [];
    };
    for (const line of lines) {
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      const item = /^[-*]\s+(.*)$/.exec(line);
      if (heading) {
        flush();
        blocks.push({ kind: "h", text: heading[1]! });
      } else if (item) {
        if (para.length) {
          blocks.push({ kind: "p", text: para.join(" ") });
          para = [];
        }
        list.push(item[1]!.replace(/\*\*(.+?)\*\*/g, "$1"));
      } else {
        if (list.length) {
          blocks.push({ kind: "ul", items: list });
          list = [];
        }
        para.push(line);
      }
    }
    flush();
  }
  return blocks;
}

export const GENERAL_EVENT_LABEL = "Umum";

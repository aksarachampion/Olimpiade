import "server-only";
import { randomUUID } from "node:crypto";
import { GUIDEBOOK_CONFIG } from "@/lib/guidebook-demo";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { get } from "@/server/lib/blob";
import { getSetting } from "@/server/lib/settings";
import { PdfPage, pdfPagesBuffer } from "@/server/demo/simple-pdf";

/**
 * Buku panduan per event. File PDF resmi diunggah panitia (Admin → Jalur Gratis & VIP) dan
 * disimpan di blob privat `guidebook/<competitionId>/<uuid>.pdf`; kuncinya di competitions.guidebook_file_key.
 * Bila belum ada file: di development dipakai PDF demo hasil generate, di production 404
 * (UI menampilkan "Buku panduan belum diunggah panitia").
 */
export const GUIDEBOOK_PREFIX = "guidebook/";
export const GUIDEBOOK_MAX_SIZE = 20 * 1024 * 1024;
export const GUIDEBOOK_MISSING_MESSAGE = "Buku panduan belum diunggah panitia.";

export const guidebookPath = (competitionId: string) => `${GUIDEBOOK_PREFIX}${competitionId}/${randomUUID()}.pdf`;
/** Kunci tersimpan hanya dipercaya bila memang berada di folder buku panduan event tersebut. */
export const isGuidebookKey = (key: string | null | undefined, competitionId: string): key is string =>
  !!key && key.startsWith(`${GUIDEBOOK_PREFIX}${competitionId}/`) && key.endsWith(".pdf");
/** PDF demo hanya boleh dipakai di luar production. */
export const guidebookDemoFallbackAllowed = () => process.env.NODE_ENV !== "production";
/** Apakah peserta bisa membaca buku panduan event ini (file terpasang, atau fallback demo di dev)? */
export const guidebookAvailable = (key: string | null | undefined) => Boolean(key) || guidebookDemoFallbackAllowed();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_STATUSES = ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING", "COMPLETED"] as const;

const jsonError = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** PDF demo (development) dari konten di lib/guidebook-demo.ts. */
export function generateDemoGuidebookPdf() {
  const cover = new PdfPage(595, 842);
  cover.rect(0, 0, 595, 842, "#10194E")
    .rect(0, 0, 595, 18, "#45D8D0")
    .rect(54, 584, 487, 2, "#45D8D0")
    .text("AKSARA CHAMPION", 54, 710, 18, { bold: true, color: "#55DED7" })
    .text("BUKU PANDUAN", 54, 640, 34, { bold: true, color: "#FFFFFF" })
    .text("KOMPETISI AKADEMIK DARING", 54, 606, 14, { color: "#FFFFFF" })
    .text("EDISI DEMO · DESEMBER 2026", 54, 552, 11, { color: "#B9C7FF" })
    .text("Informasi final mengikuti pengumuman resmi panitia.", 54, 72, 10, { color: "#FFFFFF" });
  const pages = [cover];

  for (let index = 0; index < GUIDEBOOK_CONFIG.pages.length; index += 1) {
    const section = GUIDEBOOK_CONFIG.pages[index];
    const page = new PdfPage(595, 842);
    page.rect(0, 772, 595, 70, "#10194E")
      .rect(0, 772, 595, 5, "#45D8D0")
      .text("AKSARA CHAMPION · PANDUAN DEMO", 38, 807, 12, { bold: true, color: "#FFFFFF" })
      .text(section.title, 40, 720, 23, { bold: true, color: "#10194E" });
    let y = 676;
    for (const paragraph of section.lines) {
      const words = paragraph.split(/\s+/);
      let line = "";
      const wrapped: string[] = [];
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (candidate.length > 74 && line) { wrapped.push(line); line = word; }
        else line = candidate;
      }
      if (line) wrapped.push(line);
      for (const text of wrapped) {
        page.text(text, 42, y, 12, { color: "#343A52" });
        y -= 20;
      }
      y -= 18;
    }
    page.rect(40, 58, 515, 1, "#D8DDED")
      .text(`DEMO · ${GUIDEBOOK_CONFIG.version}`, 40, 38, 9, { color: "#69718B" })
      .text(`HALAMAN ${index + 2} DARI ${GUIDEBOOK_CONFIG.pages.length + 1}`, "center", 38, 9, { color: "#69718B" });
    pages.push(page);
  }
  return pdfPagesBuffer(pages);
}

/**
 * Tanda terima baca (policy_read_sessions) + cookie untuk alur persetujuan pendaftaran.
 * Hanya untuk peserta dan hanya saat pendaftaran event sedang dibuka.
 */
async function attachPolicyReadSession(response: Response, userId: string, competitionId: string) {
  const now = new Date();
  const documentVersion = await getSetting("privacy.policy_version");
  const reusableSession = await db.policyReadSession.findFirst({
    where: { userId, documentVersion, consumedAt: null, expiresAt: { gt: now } },
    orderBy: { openedAt: "desc" },
    select: { id: true },
  });
  const sessionId = reusableSession?.id ?? randomUUID();
  if (!reusableSession) await db.policyReadSession.create({ data: { id: sessionId, userId, documentVersion, expiresAt: new Date(now.getTime() + 30 * 60 * 1000) } });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.headers.append("Set-Cookie", `ac_policy_read=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=1800${secure}`);
  response.headers.append("Set-Cookie", `ac_policy_open_event=${competitionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=1800${secure}`);
  response.headers.set("X-Policy-Document-Version", documentVersion);
  return response;
}

function pdfHeaders(source: "uploaded" | "demo", filename: string, download: boolean) {
  return {
    "Content-Type": "application/pdf",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    "X-Guidebook-Source": source,
  };
}

/**
 * GET buku panduan event untuk peserta/pengunjung yang login.
 * - Event terbit (PUBLISHED s.d. COMPLETED): semua akun yang login boleh membaca (dibaca SEBELUM mendaftar).
 * - Staf boleh membuka event apa pun.
 * - Peserta + pendaftaran sedang dibuka: sekaligus membuka tanda terima baca untuk persetujuan.
 * `forceDemo` dipakai rute /demo/buku-panduan (development saja).
 */
export async function serveGuidebook(request: Request, options: { forceDemo?: boolean } = {}) {
  const actor = await getCurrentActor();
  if (!actor) return jsonError(401, "UNAUTHENTICATED", "Silakan masuk terlebih dahulu.");
  const url = new URL(request.url);
  const competitionId = url.searchParams.get("eventId") ?? "";
  if (!UUID_RE.test(competitionId)) return jsonError(422, "VALIDATION", "Pilih event sebelum membuka buku panduan.");
  const isStaff = STAFF_ROLES.includes(actor.role);
  const competition = await db.competition.findFirst({
    where: { id: competitionId, ...(isStaff ? {} : { status: { in: [...PUBLIC_STATUSES] } }) },
    select: { id: true, slug: true, status: true, registrationOpenAt: true, registrationCloseAt: true, guidebookFileKey: true },
  });
  if (!competition) return jsonError(404, "NOT_FOUND", "Event tidak ditemukan atau belum diterbitkan.");

  const download = url.searchParams.get("download") === "1";
  const filename = `buku-panduan-${competition.slug.replace(/[^a-z0-9-]/gi, "").slice(0, 60) || "event"}.pdf`;
  let response: Response | null = null;

  if (!options.forceDemo && isGuidebookKey(competition.guidebookFileKey, competition.id)) {
    try {
      const blob = await get(competition.guidebookFileKey, { access: "private" });
      if (blob && blob.statusCode === 200) response = new Response(blob.stream, { headers: pdfHeaders("uploaded", filename, download) });
    } catch {
      if (!guidebookDemoFallbackAllowed()) return jsonError(503, "STORAGE_ERROR", "Buku panduan sementara tidak dapat dibuka. Coba lagi beberapa saat.");
    }
  }
  if (!response) {
    if (!guidebookDemoFallbackAllowed()) return jsonError(404, "GUIDEBOOK_MISSING", GUIDEBOOK_MISSING_MESSAGE);
    response = new Response(new Uint8Array(generateDemoGuidebookPdf()), { headers: pdfHeaders("demo", "buku-panduan-aksara-champion-demo.pdf", download) });
  }

  const now = new Date();
  const registrationOpen = competition.status === "PUBLISHED"
    && !!competition.registrationOpenAt && competition.registrationOpenAt <= now
    && !!competition.registrationCloseAt && competition.registrationCloseAt > now;
  if (actor.role === "PARTICIPANT" && registrationOpen) return attachPolicyReadSession(response, actor.id, competition.id);
  return response;
}

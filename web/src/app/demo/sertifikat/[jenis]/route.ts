import { getCurrentUser } from "@/server/auth/session";
import { PdfPage, pdfResponse } from "@/server/demo/simple-pdf";

// DEMO: sertifikat PDF atas nama akun yang login. Jenis: juara | partisipasi.
const KINDS = {
  juara: { title: "PIAGAM JUARA 2", line: "atas prestasinya meraih Juara 2", file: "piagam-juara-2" },
  partisipasi: { title: "SERTIFIKAT PARTISIPASI", line: "atas partisipasinya sebagai peserta", file: "sertifikat-partisipasi" },
} as const;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jenis: string }> },
) {
  // Rute demo: hanya development.
  if (process.env.NODE_ENV === "production") return new Response("Not Found", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response("Silakan masuk terlebih dahulu.", { status: 401 });

  const { jenis } = await params;
  const kind = KINDS[jenis as keyof typeof KINDS];
  if (!kind) return new Response("Jenis sertifikat tidak dikenal.", { status: 404 });

  // A4 landscape (842 x 595 pt).
  const p = new PdfPage(842, 595);
  p.rect(0, 0, 842, 595, "#FFFFFF")
    .rect(0, 535, 842, 60, "#3A4EFB")
    .rect(0, 0, 842, 14, "#E3FF3B")
    .strokeRect(28, 40, 786, 480, "#DEE0ED", 2)
    .text("AKSARA CHAMPION", 48, 557, 18, { bold: true, color: "#FFFFFF" })
    .text("Desember 2026", 680, 557, 13, { color: "#FFFFFF" })
    .text(kind.title, "center", 440, 34, { bold: true })
    .text("Diberikan kepada", "center", 395, 14, { color: "#5B6075" })
    .text(user.name, "center", 340, 36, { bold: true, color: "#2F3FD9" })
    .text(`${kind.line} pada mata pelajaran Matematika`, "center", 295, 15)
    .text("Olimpiade Aksara Champion - Jenjang SMA/SMK", "center", 272, 15)
    .text("No. AC-2026-12-MAT-000002", 60, 90, 11, { color: "#5B6075" })
    .text("Verifikasi: aksarachampions.com/verifikasi", 60, 72, 11, { color: "#5B6075" })
    .text("Panitia Aksara Champion", 600, 90, 12, { bold: true })
    .text("DOKUMEN DEMO - TIDAK SAH", "center", 140, 12, { bold: true, color: "#C62828" });

  return pdfResponse(p.toBuffer(), `${kind.file}-demo.pdf`);
}

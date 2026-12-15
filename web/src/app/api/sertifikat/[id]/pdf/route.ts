import { getCurrentActor } from "@/server/auth/session";
import { pdfResponse } from "@/server/demo/simple-pdf";
import { renderCertificatePdf } from "@/server/modules/certificates/render";
import { getOwnedCertificatePdfData, recordDownload } from "@/server/modules/certificates/service";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const safeFile = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "sertifikat";

/**
 * Unduh PDF sertifikat. Hanya pemilik yang boleh mengunduh, dan hanya untuk status ISSUED.
 * Data diambil dari database (medal hasil ranking), bukan dari pilihan frontend.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: "Sertifikat hanya untuk peserta." }, { status: 403 });

  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Sertifikat tidak ditemukan." }, { status: 404 });

  const data = await getOwnedCertificatePdfData(actor.id, id);
  if (!data) return Response.json({ error: "Sertifikat tidak ditemukan atau belum tersedia." }, { status: 404 });

  // Template yang dipakai saat terbit; desain bawaan bila tanpa latar.
  const { buffer } = await renderCertificatePdf(data, data.template);
  await recordDownload(actor.id, id);
  const file = `sertifikat-${safeFile(data.subject)}-${safeFile(data.predikat)}-${safeFile(data.number)}.pdf`;
  return pdfResponse(buffer, file, "attachment");
}

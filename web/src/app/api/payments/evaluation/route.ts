import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { createEvaluationPayment } from "@/server/modules/payments/service";

/** Buat tagihan akses evaluasi & pembahasan pasca-event (peserta Gratis). */
export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Endpoint ini khusus peserta." } }, { status: 403 });
  try {
    const payment = await createEvaluationPayment(actor, await request.json());
    return Response.json({ payment: { id: payment.id, invoiceNumber: payment.invoiceNumber, amount: payment.amount.toString(), status: payment.status } }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

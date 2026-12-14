import { NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { jsonSafe } from "@/server/lib/json-safe";
import { getBalance, listHistory } from "@/server/modules/loyalty/service";

export async function GET(request: NextRequest) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Endpoint ini khusus peserta." } }, { status: 403 });

  try {
    const take = z.coerce.number().int().min(1).max(100).default(50).parse(request.nextUrl.searchParams.get("take") ?? undefined);
    const [balance, transactions] = await Promise.all([getBalance(actor.id), listHistory(actor.id, take)]);
    // id transaksi bertipe BigInt: tanpa jsonSafe Response.json melempar error (500).
    return Response.json(jsonSafe({ balance, transactions }));
  } catch (error) {
    return errorResponse(error);
  }
}

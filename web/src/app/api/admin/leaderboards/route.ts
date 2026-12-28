import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import {
  changeLeaderboardStatus,
  deleteLeaderboardConfig,
  deleteLeaderboardPrize,
  listLeaderboardConfigs,
  saveLeaderboardConfig,
  getPrizeEligibility,
  saveLeaderboardPrize,
  assignPrizeWinner,
  changePrizeStatus,
  clearPrizeWinner,
  leaderboardConfigSchema,
} from "@/server/modules/ranking/leaderboard-config";

const jsonSafe = (value: unknown) => JSON.parse(JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item)) as unknown;

async function admin() {
  const actor = await getCurrentActor();
  if (!actor) return { actor: null, response: Response.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 }) };
  if (!STAFF_ROLES.includes(actor.role)) return { actor: null, response: Response.json({ error: "Akses khusus admin." }, { status: 403 }) };
  return { actor, response: null };
}

export async function GET() {
  const auth = await admin();
  if (auth.response) return auth.response;
  try {
    const [leaderboards, prizes] = await Promise.all([listLeaderboardConfigs(auth.actor!), getPrizeEligibility()]);
    return Response.json(jsonSafe({ leaderboards, prizes: prizes.filter((prize) => prize.kind === "LOYALTY") }));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const auth = await admin();
  if (auth.response) return auth.response;
  try {
    const body = await request.json();
    if (body.kind === "PRIZE") {
      const prizeKind = z.literal("LOYALTY").parse(body.prizeKind);
      const prize = await saveLeaderboardPrize(auth.actor!, { ...body, kind: prizeKind }, typeof body.id === "string" ? body.id : undefined);
      return Response.json(jsonSafe({ prize }), { status: 201 });
    }
    leaderboardConfigSchema.parse(body);
    const leaderboard = await saveLeaderboardConfig(auth.actor!, body, typeof body.id === "string" ? body.id : undefined);
    return Response.json(jsonSafe({ leaderboard }), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

const deleteSchema = z.object({ kind: z.enum(["LEADERBOARD", "PRIZE"]).default("LEADERBOARD"), id: z.string().uuid() });

/** Hapus konfigurasi leaderboard atau hadiah poin loyalti (yang belum punya pemenang). Ber-audit. */
export async function DELETE(request: Request) {
  const auth = await admin();
  if (auth.response) return auth.response;
  try {
    const body = deleteSchema.parse(await request.json());
    const result = body.kind === "PRIZE" ? await deleteLeaderboardPrize(auth.actor!, body.id) : await deleteLeaderboardConfig(auth.actor!, body.id);
    return Response.json(jsonSafe(result));
  } catch (error) {
    return errorResponse(error);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), id: z.string().uuid() }),
  z.object({ action: z.literal("status"), id: z.string().uuid(), status: z.enum(["DRAFT", "PUBLISHED", "INACTIVE"]) }),
  z.object({ action: z.literal("prize-status"), id: z.string().uuid(), status: z.enum(["ACTIVE", "INACTIVE"]) }),
  z.object({ action: z.literal("clear-winner"), id: z.string().uuid() }),
  z.object({ action: z.literal("assign-winner"), id: z.string().uuid(), userId: z.string().uuid(), note: z.string().trim().max(500).optional() }),
]);

export async function PATCH(request: Request) {
  const auth = await admin();
  if (auth.response) return auth.response;
  try {
    const body = actionSchema.parse(await request.json());
    if (body.action === "publish") {
      return Response.json(jsonSafe({ leaderboard: await changeLeaderboardStatus(auth.actor!, body.id, "PUBLISHED") }));
    }
    if (body.action === "status") {
      return Response.json(jsonSafe({ leaderboard: await changeLeaderboardStatus(auth.actor!, body.id, body.status) }));
    }
    if (body.action === "prize-status") {
      return Response.json(jsonSafe({ prize: await changePrizeStatus(auth.actor!, body.id, body.status) }));
    }
    if (body.action === "clear-winner") {
      return Response.json(jsonSafe({ prize: await clearPrizeWinner(auth.actor!, body.id) }));
    }
    return Response.json(jsonSafe({ prize: await assignPrizeWinner(auth.actor!, body.id, body.userId, body.note) }));
  } catch (error) {
    return errorResponse(error);
  }
}

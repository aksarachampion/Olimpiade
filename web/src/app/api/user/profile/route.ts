import { NextRequest } from "next/server";
import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { getParticipantProfile, saveProfile } from "@/server/modules/profile/service";

async function participantActor() {
  const actor = await getCurrentActor();
  if (!actor) return { response: Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 }) };
  if (actor.role !== "PARTICIPANT") return { response: Response.json({ error: { code: "FORBIDDEN", message: "Endpoint ini khusus peserta." } }, { status: 403 }) };
  return { actor };
}

export async function GET() {
  const auth = await participantActor();
  if ("response" in auth) return auth.response;
  try {
    return Response.json({ profile: await getParticipantProfile(auth.actor.id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: NextRequest) {
  const auth = await participantActor();
  if ("response" in auth) return auth.response;
  try {
    await saveProfile(auth.actor.id, await request.json());
    return Response.json({ profile: await getParticipantProfile(auth.actor.id) });
  } catch (error) {
    return errorResponse(error);
  }
}

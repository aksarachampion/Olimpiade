import type { Metadata } from "next";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { getParticipantPrograms } from "@/server/modules/affiliate/service";
import { SobatAksaraDashboard } from "./sobat-dashboard";

export const metadata: Metadata = { title: "Sobat Aksara" };
export const dynamic = "force-dynamic";

export default async function SobatAksaraPage() {
  await requireParticipant();
  const actor = await getCurrentActor();
  const programs = actor ? await getParticipantPrograms(actor.id) : [];
  return <SobatAksaraDashboard programs={programs} />;
}

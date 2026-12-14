import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { requireParticipant } from "@/server/auth/session";
import { isUuid, safeReturnPath } from "@/lib/wizard-draft";
import { TwibbonMaker } from "./twibbon-maker";

export const metadata: Metadata = { title: "Twibbon" };

export default async function TwibbonPage({ searchParams }: PageProps<"/twibbon">) {
  const user = await requireParticipant();
  const params = await searchParams;
  // Jalur kembali ke wizard pendaftaran; hanya /event/daftar… yang diterima (cegah open redirect).
  const returnPath = safeReturnPath(params.kembali);
  const eventId = isUuid(params.eventId) ? params.eventId : undefined;
  const requirementId = isUuid(params.syarat) ? params.syarat : undefined;
  return (
    <>
      <PageHeader
        title="Twibbon Aksara Champion"
        subtitle="Pasang fotomu di bingkai resmi, unduh, lalu posting di Instagram. Ini syarat pertama jalur Gratis."
        showSearch={false}
      />
      <TwibbonMaker
        defaultName={user.name}
        returnTo={returnPath ? { href: returnPath, competitionId: eventId, requirementId } : undefined}
      />
    </>
  );
}

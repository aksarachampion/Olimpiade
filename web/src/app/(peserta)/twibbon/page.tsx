import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { isUuid, safeReturnPath } from "@/lib/wizard-draft";
import { TwibbonMaker } from "./twibbon-maker";
import { db } from "@/server/db";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { twibbonFrameVersion } from "@/server/modules/registrations/twibbon-frame";

export const metadata: Metadata = { title: "Twibbon" };
export const dynamic = "force-dynamic";

export default async function TwibbonPage({ searchParams }: PageProps<"/twibbon">) {
  const user = await requireParticipant();
  const params = await searchParams;
  // Jalur kembali ke wizard pendaftaran; hanya /event/daftar… yang diterima (cegah open redirect).
  const returnPath = safeReturnPath(params.kembali);
  const eventId = isUuid(params.eventId) ? params.eventId : undefined;
  const requirementId = isUuid(params.syarat) ? params.syarat : undefined;
  // Tautan dari pendaftaran membawa eventId yang dipilih peserta. Untuk akses langsung,
  // gunakan pendaftaran aktif terakhir sebelum mencari event yang sedang dibuka.
  const now = new Date();
  const actor = await getCurrentActor();
  let frameEventId = eventId;
  if (!frameEventId) {
    const [registrations, comp] = await Promise.all([
      actor
        ? db.registration.findMany({
            where: { userId: actor.id, status: { not: "CANCELLED" } },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: { competitionId: true, status: true, competition: { select: { eventEndAt: true } } },
          })
        : Promise.resolve([]),
      db.competition.findFirst({ where: { ...excludeDemoCompetitions, status: "PUBLISHED", registrationCloseAt: { gt: now } }, orderBy: { registrationOpenAt: "asc" }, select: { id: true } }),
    ]);
    const running = registrations.filter((registration) => !registration.competition.eventEndAt || registration.competition.eventEndAt > now);
    const activeRegistration = registrations.find((registration) => registration.status === "ACTIVE");
    const current = running[0] ?? registrations[0];
    frameEventId = activeRegistration?.competitionId ?? comp?.id ?? current?.competitionId;
  }
  // File disimpan dengan path tetap per event; versi unik mencegah browser memakai respons lama setelah admin menimpa PNG.
  const frameVersion = frameEventId ? await twibbonFrameVersion(frameEventId) : null;
  const frameUrl = frameEventId && frameVersion
    ? `/api/twibbon/frame?eventId=${frameEventId}&v=${frameVersion}`
    : undefined;
  return (
    <>
      <PageHeader
        title="Twibbon Aksara Champion"
        subtitle="Pasang fotomu di bingkai resmi, unduh, lalu posting di Instagram. Ini syarat pertama jalur Gratis."
        showSearch={false}
      />
      <TwibbonMaker
        defaultName={user.name}
        frameUrl={frameUrl}
        returnTo={returnPath ? { href: returnPath, competitionId: eventId, requirementId } : undefined}
      />
    </>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { db } from "@/server/db";
import { getParticipantProfile } from "@/server/modules/profile/service";
import type { JenjangId, ProfileData } from "@/lib/sample/profil";
import { ProfileForm, type Participation } from "./profile-form";

export const metadata: Metadata = { title: "Profil" };

/** Kode jenjang di database → pilihan jenjang pada form profil. */
const formJenjangByCode: Record<string, JenjangId> = { SD: "SD", SMP: "SMP", SMA: "SMA", UNIVERSITAS: "PT" };

export default async function ProfilPage() {
  const user = await requireParticipant();
  const actor = await getCurrentActor();
  if (!actor) throw new Error("Sesi tidak ditemukan.");
  const [profile, levels, account, registrations] = await Promise.all([
    getParticipantProfile(actor.id),
    db.educationLevel.findMany({ where: { isActive: true }, select: { id: true, code: true } }),
    db.user.findUnique({ where: { id: actor.id }, select: { createdAt: true } }),
    db.registration.findMany({
      where: { userId: actor.id, status: { notIn: ["DRAFT", "CANCELLED"] } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        registrationType: true,
        status: true,
        competition: { select: { name: true, eventStartAt: true } },
        _count: { select: { subjects: true } },
      },
    }),
  ]);
  const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
  const memberSince = account ? dateFormat.format(account.createdAt) : "-";
  const participations: Participation[] = registrations.map((r) => ({
    id: r.id,
    eventName: r.competition.name,
    eventDate: r.competition.eventStartAt ? dateFormat.format(r.competition.eventStartAt) : null,
    type: r.registrationType,
    status: r.status,
    subjects: r._count.subjects,
  }));

  const levelIds: Partial<Record<JenjangId, string>> = {};
  for (const level of levels) {
    const jenjang = formJenjangByCode[level.code];
    if (jenjang) levelIds[jenjang] = level.id;
  }

  // Data dari database; akun baru hanya terisi nama dari akun.
  const initial: ProfileData = profile
    ? {
        fullName: profile.fullName,
        gender: profile.gender ?? "",
        address: profile.address,
        whatsapp: profile.whatsappNumber,
        school: profile.schoolName,
        jenjang: profile.educationLevel ? (formJenjangByCode[profile.educationLevel.code] ?? "") : "",
        grade: profile.grade ?? "",
      }
    : { fullName: user.name, gender: "", address: "", whatsapp: "", school: "", jenjang: "", grade: "" };

  return (
    <>
      <PageHeader
        title="Profil"
        subtitle="Lengkapi data diri agar pendaftaran event dan sertifikat sesuai."
      />
      <ProfileForm
        email={user.email}
        role={user.role}
        memberSince={memberSince}
        participations={participations}
        initial={initial}
        levelIds={levelIds}
        educationLockedUntil={profile?.educationChangeAvailableAt ?? null}
        hasProfile={!!profile}
      />
    </>
  );
}

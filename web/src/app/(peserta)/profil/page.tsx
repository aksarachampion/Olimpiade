import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { db } from "@/server/db";
import { getParticipantProfile } from "@/server/modules/profile/service";
import type { JenjangId, ProfileData } from "@/lib/sample/profil";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profil" };

/** Kode jenjang di database → pilihan jenjang pada form profil. */
const formJenjangByCode: Record<string, JenjangId> = { SD: "SD", SMP: "SMP", SMA: "SMA", UNIVERSITAS: "PT" };

export default async function ProfilPage() {
  const user = await requireParticipant();
  const actor = await getCurrentActor();
  if (!actor) throw new Error("Sesi tidak ditemukan.");
  const [profile, levels, account] = await Promise.all([
    getParticipantProfile(actor.id),
    db.educationLevel.findMany({ where: { isActive: true }, select: { id: true, code: true } }),
    db.user.findUnique({ where: { id: actor.id }, select: { createdAt: true } }),
  ]);
  const memberSince = account
    ? new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(account.createdAt)
    : "-";

  const levelIds: Partial<Record<JenjangId, string>> = {};
  for (const level of levels) {
    const jenjang = formJenjangByCode[level.code];
    if (jenjang) levelIds[jenjang] = level.id;
  }

  // Data dari database; akun baru hanya terisi nama dari akun.
  const initial: ProfileData = profile
    ? {
        fullName: profile.fullName,
        address: profile.address,
        whatsapp: profile.whatsappNumber,
        school: profile.schoolName,
        jenjang: profile.educationLevel ? (formJenjangByCode[profile.educationLevel.code] ?? "") : "",
        grade: profile.grade ?? "",
      }
    : { fullName: user.name, address: "", whatsapp: "", school: "", jenjang: "", grade: "" };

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
        initial={initial}
        levelIds={levelIds}
        educationLockedUntil={profile?.educationChangeAvailableAt ?? null}
        hasProfile={!!profile}
      />
    </>
  );
}

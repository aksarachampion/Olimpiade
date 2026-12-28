import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { getProfile } from "@/server/modules/profile/service";
import { AccountSettings, type Consent } from "./account-settings";

export const metadata: Metadata = { title: "Pengaturan Akun" };

const fmtWib = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" })
    .format(d)
    .replace(/(\d{2})[:.](\d{2})$/, "$1.$2") + " WIB";

/** Persetujuan wali diminta untuk peserta jenjang SD/SMP (di bawah umur). */
const GUARDIAN_LEVELS = new Set(["SD", "SMP"]);

export default async function PengaturanPage() {
  const user = await requireParticipant();
  const actor = await getCurrentActor();
  const profile = actor ? await getProfile(actor.id) : null;

  const consent: Consent = {
    privacyAcceptedAt: profile?.privacyConsentAt ? fmtWib(profile.privacyConsentAt) : null,
    policyVersion: profile?.privacyPolicyVersion ?? null,
    guardianConsentAt: profile?.guardianConsentAt ? fmtWib(profile.guardianConsentAt) : null,
    guardianRequired: profile?.educationLevel ? GUARDIAN_LEVELS.has(profile.educationLevel.code) : false,
    levelName: profile?.educationLevel?.name ?? null,
  };

  return (
    <>
      <PageHeader
        title="Pengaturan Akun"
        subtitle="Kelola password, sesi login, dan persetujuan data."
      />
      <AccountSettings email={user.email} name={user.name} consent={consent} />
    </>
  );
}

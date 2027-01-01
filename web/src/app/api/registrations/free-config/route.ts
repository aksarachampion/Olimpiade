import { getCurrentActor } from "@/server/auth/session";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { db } from "@/server/db";
import { isCurrentFreeEvidenceConfiguration } from "@/server/modules/registrations/policies";
import { getProfile, isProfileComplete } from "@/server/modules/profile/service";
import { subjectsForEducationLevel } from "@/lib/registration-flow";
import { openLevelIdsFor } from "@/server/modules/master/eligibility";

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: "Khusus akun peserta." }, { status: 403 });

  const now = new Date();
  const rawEventId = new URL(request.url).searchParams.get("eventId");
  if (rawEventId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawEventId)) {
    return Response.json({ config: null, code: "INVALID_EVENT_ID", error: "ID event yang dipilih tidak valid." }, { status: 400 });
  }
  const requestedEventId = rawEventId ?? undefined;
  const competitionInclude = {
    freeRequirements: {
      where: { isActive: true, isRequired: true, inputType: "FILE_UPLOAD" as const },
      orderBy: { sortOrder: "asc" as const },
      select: { id: true, title: true, description: true, minFiles: true, sortOrder: true, actionUrl: true, actionLabel: true, inputType: true },
    },
    subjects: {
      where: { status: "SCHEDULED" as const, subject: { isActive: true } },
      orderBy: { windowStartAt: "asc" as const },
      select: { id: true, subject: { select: { name: true, educationLevelId: true } } },
    },
  };
  const openCompetition = await db.competition.findFirst({
    where: {
      ...(requestedEventId ? { id: requestedEventId } : excludeDemoCompetitions),
      status: "PUBLISHED",
      registrationOpenAt: { lte: now },
      registrationCloseAt: { gt: now },
    },
    orderBy: { registrationOpenAt: "desc" },
    include: competitionInclude,
  });
  const activeRegistration = openCompetition ? null : await db.registration.findFirst({
    where: { userId: actor.id, status: "ACTIVE", ...(requestedEventId ? { competitionId: requestedEventId } : {}) },
    orderBy: { activatedAt: "desc" },
    select: { competition: { include: competitionInclude } },
  });
  const competition = openCompetition ?? activeRegistration?.competition ?? null;
  if (!competition) {
    if (requestedEventId) console.error("[registration-config] selected event is not open and participant has no active registration", { competitionId: requestedEventId });
    return Response.json({ config: null, code: requestedEventId ? "EVENT_UNAVAILABLE" : "NO_ACTIVE_EVENT", error: requestedEventId ? "Event yang dipilih sudah tidak aktif atau pendaftarannya ditutup." : "Belum ada event aktif yang bisa dipilih." }, { status: requestedEventId ? 404 : 200 });
  }

  const freeConfigurationValid = !competition.freeRegistrationEnabled || isCurrentFreeEvidenceConfiguration(competition.freeRequirements);
  // Tiga query ini tidak saling bergantung: jalankan bersamaan agar halaman daftar cepat terbuka.
  const [kisiGrantedCount, profile, existing] = await Promise.all([
    db.registration.count({ where: { competitionId: competition.id, kisiGrantedAt: { not: null } } }),
    getProfile(actor.id),
    db.registration.findFirst({
      where: { userId: actor.id, competitionId: competition.id, status: { not: "CANCELLED" } },
      select: {
        id: true,
        status: true,
        registrationType: true,
        priceAmount: true,
        affiliateReferral: { select: { discountAmount: true, code: { select: { code: true } } } },
        submissions: { select: { freeRequirementId: true, status: true, reviewNote: true, valueText: true } },
        payments: { where: { purpose: "REGISTRATION" }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true, qrPayload: true, amount: true, status: true, expiresAt: true, manualProofFileKey: true, manualProofUploadedAt: true } },
        subjects: { select: { competitionSubjectId: true, competitionSubject: { select: { subject: { select: { name: true } } } } } },
      },
    }),
  ]);
  if (!profile || !isProfileComplete(profile) || !profile.educationLevelId) {
    return Response.json({ error: "Lengkapi profil dan pilih jenjang pendidikan sebelum mendaftar.", code: "PROFILE_INCOMPLETE", redirectTo: "/profil" }, { status: 409 });
  }
  const eventSubjects = competition.subjects.map((subject) => ({
    id: subject.id,
    name: subject.subject.name,
    educationLevelId: subject.subject.educationLevelId,
  }));
  const subjectsForLevel = subjectsForEducationLevel(eventSubjects, profile.educationLevelId, await openLevelIdsFor(profile.educationLevelId));
  const isTryout = competition.eventType === "TRY_OUT";
  const subjectConfigError = isTryout && profile.educationLevel?.code !== "SMA"
    ? "Try Out hanya untuk peserta jenjang SMA/sederajat."
    : subjectsForLevel.length === 0
    ? competition.subjects.length === 0
      ? "Event aktif belum memiliki mata pelajaran terjadwal. Hubungi panitia."
      : `Event aktif belum memiliki mata pelajaran terjadwal untuk jenjang ${profile.educationLevel?.name ?? "profilmu"}. Hubungi panitia.`
    : undefined;
  if (subjectConfigError) {
    console.error("[registration-config] active event has no scheduled subjects for participant level", {
      competitionId: competition.id,
      educationLevelId: profile.educationLevelId,
      scheduledSubjects: competition.subjects.length,
    });
  }
  return Response.json({
    config: {
      competition: { id: competition.id, name: competition.name, groupLink: existing?.status === "ACTIVE" ? competition.groupLink : null },
      educationLevel: profile?.educationLevel?.name ?? "Belum diatur",
      tryout: isTryout,
      requirements: competition.freeRegistrationEnabled && freeConfigurationValid ? competition.freeRequirements : [],
      freeEnabled: competition.freeRegistrationEnabled && freeConfigurationValid,
      vipEnabled: competition.vipRegistrationEnabled,
      maxSubjectsFree: competition.maxSubjectsFree,
      maxSubjectsVip: competition.maxSubjectsVip,
      pricing: {
        vipPrice: competition.vipPrice.toString(),
        vipIncludedSubjects: competition.vipIncludedSubjects,
        vipExtraSubjectPrice: competition.vipExtraSubjectPrice.toString(),
      },
      kisi: {
        quota: competition.kisiQuota,
        vipCount: competition.kisiVipCount,
        freeCount: competition.kisiFreeCount,
        granted: kisiGrantedCount,
      },
      existingRegistration: existing ? {
        id: existing.id,
        status: existing.status,
        registrationType: existing.registrationType,
        priceAmount: existing.priceAmount.toString(),
        // Diskon sudah termasuk di priceAmount, jadi tetap dikirim walau referralnya kemudian dibatalkan admin.
        referral: existing.registrationType === "VIP" && existing.affiliateReferral
          ? { code: existing.affiliateReferral.code.code, discountAmount: existing.affiliateReferral.discountAmount.toString() }
          : null,
        submissions: existing.submissions,
        subjectNames: existing.subjects.flatMap((item) => item.competitionSubject?.subject?.name ? [item.competitionSubject.subject.name] : []),
        subjects: existing.subjects.flatMap((item) => item.competitionSubject?.subject?.name
          ? [{ competitionSubjectId: item.competitionSubjectId, competitionSubject: { subject: { name: item.competitionSubject.subject.name } } }]
          : []),
        payment: existing.payments[0] ? {
          id: existing.payments[0].id,
          qrPayload: existing.payments[0].qrPayload ?? "",
          amount: existing.payments[0].amount.toString(),
          status: existing.payments[0].status,
          expiresAt: existing.payments[0].expiresAt,
          hasProof: Boolean(existing.payments[0].manualProofFileKey),
          hasUploadedProof: Boolean(existing.payments[0].manualProofUploadedAt),
        } : null,
      } : null,
      subjects: subjectsForLevel.map(({ id, name }) => ({ id, name })),
    },
    error: subjectConfigError ?? (competition.freeRegistrationEnabled && !freeConfigurationValid
      ? `Persyaratan Gratis belum dikonfigurasi sesuai aturan terbaru.${competition.vipRegistrationEnabled ? " Jalur VIP masih tersedia." : ""}`
      : !competition.freeRegistrationEnabled && !competition.vipRegistrationEnabled
        ? "Event aktif, tetapi jalur Gratis dan VIP belum dibuka oleh panitia."
        : undefined),
    code: subjectConfigError ? "NO_SUBJECTS_FOR_LEVEL" : undefined,
  });
}

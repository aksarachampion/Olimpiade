/**
 * Mapel boleh diikuti bila jenjangnya sama dengan jenjang profil, atau termasuk jenjang tambahan
 * (kategori terbuka) yang mengizinkan jenjang profil tersebut (`openLevelIds`).
 */
export function isSubjectForEducationLevel(subjectLevelId: string, profileLevelId: string, openLevelIds: readonly string[] = []) {
  return subjectLevelId === profileLevelId || openLevelIds.includes(subjectLevelId);
}

export function subjectsForEducationLevel<T extends { educationLevelId: string }>(subjects: T[], profileLevelId: string, openLevelIds: readonly string[] = []) {
  return subjects.filter((subject) => isSubjectForEducationLevel(subject.educationLevelId, profileLevelId, openLevelIds));
}

export function retainSelectedSubjects(selected: string[], available: string[]) {
  const availableSubjects = new Set(available);
  return selected.filter((subject) => availableSubjects.has(subject));
}

export function hasSubjectsForCheckout(subjectIds: readonly unknown[]) {
  return subjectIds.length > 0;
}

export function hasValidSubjectCount(subjectIds: readonly unknown[], maximum: number) {
  return subjectIds.length > 0 && subjectIds.length <= maximum;
}

export function canContinueWithRegistrationPackage(
  registrationType: "FREE" | "VIP",
  options: {
    freeEnabled: boolean;
    vipEnabled: boolean;
    existingRegistration: { registrationType: "FREE" | "VIP"; status: string } | null;
  },
) {
  if (registrationType === "FREE") {
    return options.freeEnabled
      && (!options.existingRegistration
        || (options.existingRegistration.registrationType === "FREE" && options.existingRegistration.status === "REJECTED"));
  }
  return options.vipEnabled
    && (!options.existingRegistration
      || (options.existingRegistration.registrationType === "VIP" && options.existingRegistration.status === "AWAITING_PAYMENT"));
}

export function consentMatchesEvent(consentEventId: string | undefined, requestedEventId: string) {
  return consentEventId === requestedEventId;
}

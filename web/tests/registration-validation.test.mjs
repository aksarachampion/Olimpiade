import assert from "node:assert/strict";
import test from "node:test";
import { isEmailAlreadyRegisteredError, registerSchema, registrationFailure } from "../src/lib/registration-validation.ts";

const validForm = {
  name: "Peserta Uji",
  gender: "MALE",
  email: "Peserta.Uji@example.com",
  password: "Password123",
  confirmPassword: "Password123",
  address: "Jl. Contoh nomor 12, Jakarta",
  whatsappNumber: "081234567890",
  birthDate: "2005-04-23",
  schoolName: "Sekolah Contoh",
  educationLevelCode: "SD",
};

test("registration transforms email and Indonesian phone into stored canonical values", () => {
  const parsed = registerSchema.parse(validForm);
  assert.equal(parsed.email, "peserta.uji@example.com");
  assert.equal(parsed.whatsappNumber, "+6281234567890");
  assert.equal(parsed.address, validForm.address);
});

for (const code of ["SD", "SMP", "SMA", "UNIVERSITAS"]) {
  test(`registration schema accepts education level ${code}`, () => {
    assert.equal(registerSchema.parse({ ...validForm, educationLevelCode: code }).educationLevelCode, code);
  });
}

test("registration rejects missing address but does not require place of birth", () => {
  assert.equal(registerSchema.safeParse({ ...validForm, address: "" }).success, false);
  assert.equal(registerSchema.safeParse(validForm).success, true);
});

test("registration requires a valid gender selection", () => {
  assert.equal(registerSchema.safeParse({ ...validForm, gender: "" }).success, false);
  assert.equal(registerSchema.safeParse({ ...validForm, gender: "OTHER" }).success, false);
  assert.equal(registerSchema.parse({ ...validForm, gender: "FEMALE" }).gender, "FEMALE");
});

test("registration rejects malformed phone, weak password, and mismatched confirmation", () => {
  assert.equal(registerSchema.safeParse({ ...validForm, whatsappNumber: "nomor-invalid" }).success, false);
  assert.equal(registerSchema.safeParse({ ...validForm, password: "password123" }).success, false);
  assert.equal(registerSchema.safeParse({ ...validForm, confirmPassword: "Password321" }).success, false);
});

test("duplicate-email database errors are identified without masking other unique conflicts", () => {
  assert.equal(isEmailAlreadyRegisteredError({ code: "P2002", meta: { target: ["email"] } }), true);
  assert.equal(isEmailAlreadyRegisteredError({ code: "P2002", meta: { target: "users_email_key" } }), true);
  assert.equal(isEmailAlreadyRegisteredError({ code: "P2002", meta: { target: ["education_levels_code_key"] } }), false);
  assert.equal(isEmailAlreadyRegisteredError({ code: "P2022" }), false);
});

test("registration reports a pending privacy migration instead of hiding its database constraint", () => {
  const failure = registrationFailure({ code: "P2011", meta: { constraint: "participant_profiles_privacy_consent_at_not_null" } }, "ref-1");
  assert.equal(failure.category, "database_migration_required");
  assert.match(failure.message, /migration database/);
  const missingMetaError = Object.assign(new Error("Null constraint violation privacy_consent_at"), { code: "P2011" });
  const missingMeta = registrationFailure(missingMetaError, "ref-2");
  assert.equal(missingMeta.category, "database_migration_required");
  assert.deepEqual(missingMeta.target, ["privacy_consent_at"]);
});

test("registration error response does not expose raw database messages or secrets", () => {
  const failure = registrationFailure(new Error("password=secret database internals"), "ref-safe");
  assert.equal(failure.category, "internal_error");
  assert.match(failure.message, /ref-safe/);
  assert.doesNotMatch(failure.message, /secret|internals/);
  assert.equal("message" in failure, true); // message is the safe user-facing message, not the thrown error text.
});

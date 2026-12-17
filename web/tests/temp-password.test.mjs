import assert from "node:assert/strict";
import test from "node:test";
import { registerSchema } from "../src/lib/registration-validation.ts";
import { generateTempPassword } from "../src/lib/temp-password.ts";

const baseForm = {
  name: "Peserta Uji",
  gender: "MALE",
  email: "peserta.uji@example.com",
  address: "Jl. Contoh nomor 12, Jakarta",
  whatsappNumber: "081234567890",
  birthDate: "2005-04-23",
  schoolName: "Sekolah Contoh",
  educationLevelCode: "SD",
};

test("temporary password satisfies the registration password rules", () => {
  for (let i = 0; i < 500; i += 1) {
    const password = generateTempPassword();
    assert.match(password, /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
    assert.ok(password.length >= 12);
    const parsed = registerSchema.safeParse({ ...baseForm, password, confirmPassword: password });
    assert.ok(parsed.success, `password ${password} ditolak: ${parsed.success ? "" : parsed.error.issues.map((x) => x.message).join(", ")}`);
  }
});

test("temporary password avoids look-alike characters and is not repeated", () => {
  const seen = new Set();
  for (let i = 0; i < 500; i += 1) {
    const password = generateTempPassword();
    assert.doesNotMatch(password, /[IlO01]/);
    seen.add(password);
  }
  assert.equal(seen.size, 500);
});

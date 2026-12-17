import test from "node:test";
import assert from "node:assert/strict";
import { buildPasswordResetEmail } from "../src/lib/password-reset-template.ts";

test("password reset email uses a non-sensitive subject and professional identity", () => {
  const mail = buildPasswordResetEmail("Peserta Uji", "peserta@example.test", "123456", 15);
  assert.equal(mail.subject, "Kode verifikasi reset password - Aksara Champion");
  assert.doesNotMatch(mail.subject, /\d{6}/);
  assert.match(mail.html ?? "", /Aksara Champion/);
  assert.match(mail.html ?? "", /123456/);
  assert.match(mail.text, /15 menit/);
  assert.equal(mail.to, "peserta@example.test");
});

import test from "node:test";
import assert from "node:assert/strict";
import { extraPaidSubjects, hasKisiEntitlement, kisiAllowance } from "../src/server/modules/registrations/policies.ts";

test("each paid extra subject adds one kisi on top of the package base", () => {
  assert.equal(kisiAllowance("FREE", 1, 0), 1);
  assert.equal(kisiAllowance("FREE", 1, 2), 3);
  assert.equal(kisiAllowance("VIP", 2, 1), 3);
  assert.equal(kisiAllowance("VIP", 10, 1), 3);
  assert.equal(kisiAllowance("FREE", 1, -3), 1);
  assert.equal(extraPaidSubjects("FREE", 6, 5), 1);
  assert.equal(extraPaidSubjects("FREE", 3, 5), 0);
  assert.equal(extraPaidSubjects("VIP", 7, 5), 2);
  assert.equal(extraPaidSubjects("VIP", 4, 3), 1);
});

test("kisi package caps cannot be raised by event settings", () => {
  assert.equal(kisiAllowance("FREE", 10), 1);
  assert.equal(kisiAllowance("VIP", 10), 2);
  assert.equal(kisiAllowance("VIP", 1), 1);
  assert.equal(kisiAllowance("FREE", 0), 0);
});

test("kisi access needs an active registration, an early slot, and a verified full payment", () => {
  const base = { status: "ACTIVE", registrationType: "VIP", earlySlotGranted: true, priceAmount: 30000n, paidAmounts: [30000n] };
  assert.equal(hasKisiEntitlement(base), true);
  assert.equal(hasKisiEntitlement({ ...base, status: "AWAITING_PAYMENT" }), false);
  assert.equal(hasKisiEntitlement({ ...base, earlySlotGranted: false }), false);
  assert.equal(hasKisiEntitlement({ ...base, paidAmounts: [] }), false);
  assert.equal(hasKisiEntitlement({ ...base, paidAmounts: [20000n] }), false);
  assert.equal(hasKisiEntitlement({ ...base, priceAmount: 0n, paidAmounts: [] }), false);
});

test("free registrations only need a paid record when their stored price is nonzero", () => {
  assert.equal(hasKisiEntitlement({ status: "ACTIVE", registrationType: "FREE", earlySlotGranted: true, priceAmount: 0n, paidAmounts: [] }), true);
  assert.equal(hasKisiEntitlement({ status: "ACTIVE", registrationType: "FREE", earlySlotGranted: true, priceAmount: 10000n, paidAmounts: [] }), false);
});

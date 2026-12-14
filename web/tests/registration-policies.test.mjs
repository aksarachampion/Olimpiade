import test from "node:test";
import assert from "node:assert/strict";
import {
  hasRequiredEvidence,
  FREE_EVIDENCE_RULES,
  isCurrentFreeEvidenceConfiguration,
  isVipEarlyEligible,
  nextVipOrdinal,
  VIP_EARLY_BENEFIT_LIMIT,
  VIP_INITIAL_LOYALTY_POINTS,
} from "../src/server/modules/registrations/policies.ts";
import { freeTotal, vipAddonPrice, vipTotal } from "../src/lib/pricing.ts";

test("VIP includes 5 subjects and each extra subject costs Rp10.000", () => {
  const pricing = { vipPrice: 30000, vipIncludedSubjects: 5, vipExtraSubjectPrice: 10000 };
  for (let count = 1; count <= 10; count += 1) {
    assert.equal(vipTotal(count, pricing), 30000 + Math.max(0, count - 5) * 10000, `VIP ${count} mapel`);
  }
  assert.equal(vipAddonPrice(5, 1, pricing), 10000);
  assert.equal(vipAddonPrice(3, 2, pricing), 0);
  assert.equal(vipAddonPrice(4, 3, pricing), 20000);
});

test("FREE totals remain zero through five subjects, then add Rp10.000 per subject", () => {
  for (let count = 1; count <= 10; count += 1) {
    assert.equal(freeTotal(count), Math.max(0, count - 5) * 10_000, `Gratis ${count} mapel`);
  }
});

test("demo event price cases match the advertised 5, 6, and 10 subject totals", () => {
  const pricing = { vipPrice: 30000, vipIncludedSubjects: 5, vipExtraSubjectPrice: 10000 };
  for (const [count, freeExpected, vipExpected] of [[5, 0, 30000], [6, 10000, 40000], [7, 20000, 50000], [10, 50000, 80000]]) {
    assert.equal(freeTotal(count, 5, 10000), freeExpected, `Gratis ${count} mapel`);
    assert.equal(vipTotal(count, pricing), vipExpected, `VIP ${count} mapel`);
  }
});

test("the VIP early benefit is limited to ordinals 1 through 300", () => {
  assert.equal(VIP_EARLY_BENEFIT_LIMIT, 300);
  assert.equal(isVipEarlyEligible(1), true);
  assert.equal(isVipEarlyEligible(300), true);
  assert.equal(isVipEarlyEligible(301), false);
  assert.equal(isVipEarlyEligible(0), false);
});

test("VIP ordinal advances from allocation history, including inactive registrations", () => {
  assert.equal(nextVipOrdinal(null), 1);
  assert.equal(nextVipOrdinal(42), 43);
});

test("VIP welcome points are configured as two and required evidence honors file counts", () => {
  assert.equal(VIP_INITIAL_LOYALTY_POINTS, 2);
  assert.equal(hasRequiredEvidence(5, 5), true);
  assert.equal(hasRequiredEvidence(4, 5), false);
  assert.equal(hasRequiredEvidence(0, 1), false);
});

test("FREE evidence configuration must match the ordered five requirements and file counts", () => {
  const configured = FREE_EVIDENCE_RULES.map((item, index) => ({ ...item, sortOrder: index + 1 }));
  assert.equal(isCurrentFreeEvidenceConfiguration(configured), true);
  assert.equal(isCurrentFreeEvidenceConfiguration([...configured].reverse()), false);
  // Admin boleh mengubah judul & jumlah bukti (1–5), tapi tidak boleh kosong / di luar batas.
  assert.equal(isCurrentFreeEvidenceConfiguration(configured.map((item, index) => index === 4 ? { ...item, minFiles: 5, title: "Share ke 5 grup" } : item)), true);
  assert.equal(isCurrentFreeEvidenceConfiguration(configured.map((item, index) => index === 4 ? { ...item, minFiles: 6 } : item)), false);
  assert.equal(isCurrentFreeEvidenceConfiguration(configured.map((item, index) => index === 0 ? { ...item, title: " " } : item)), false);
  assert.equal(isCurrentFreeEvidenceConfiguration(configured.slice(0, 4)), false);
});

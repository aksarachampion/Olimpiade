import test from "node:test";
import assert from "node:assert/strict";
import { calculateAffiliateEarnings, calculateReferralVipPrice } from "../src/lib/affiliate-pricing.ts";
import { buildReferralCode } from "../src/lib/affiliate-code.ts";

const feeTiers = [
  { minimumReferrals: 1, maximumReferrals: 50, amount: "50000" },
  { minimumReferrals: 51, maximumReferrals: 250, amount: "100000" },
  { minimumReferrals: 251, maximumReferrals: 500, amount: "200000" },
  { minimumReferrals: 501, maximumReferrals: 750, amount: "300000" },
  { minimumReferrals: 751, maximumReferrals: null, amount: "350000" },
];
const bonusTiers = [
  { minimumReferrals: 1, maximumReferrals: 250, amount: "3000" },
  { minimumReferrals: 251, maximumReferrals: 500, amount: "4000" },
  { minimumReferrals: 501, maximumReferrals: null, amount: "5000" },
];

test("affiliate earnings match all published referral boundaries", () => {
  const expected = new Map([
    [0, ["0", "0", "0", "0"]],
    [1, ["50000", "3000", "3000", "53000"]],
    [5, ["50000", "3000", "15000", "65000"]],
    [50, ["50000", "3000", "150000", "200000"]],
    [51, ["100000", "3000", "153000", "253000"]],
    [100, ["100000", "3000", "300000", "400000"]],
    [250, ["100000", "3000", "750000", "850000"]],
    [251, ["200000", "4000", "1004000", "1204000"]],
    [300, ["200000", "4000", "1200000", "1400000"]],
    [500, ["200000", "4000", "2000000", "2200000"]],
    [501, ["300000", "5000", "2505000", "2805000"]],
    [600, ["300000", "5000", "3000000", "3300000"]],
    [750, ["300000", "5000", "3750000", "4050000"]],
    [751, ["350000", "5000", "3755000", "4105000"]],
    [800, ["350000", "5000", "4000000", "4350000"]],
  ]);
  for (const [count, values] of expected) {
    const actual = calculateAffiliateEarnings(count, feeTiers, bonusTiers);
    assert.deepEqual([actual.feeAmount, actual.bonusPerReferral, actual.bonusAmount, actual.totalAmount], values, `referral count ${count}`);
  }
});

test("referral discount only reduces the VIP base price", () => {
  assert.deepEqual(calculateReferralVipPrice(BigInt(35000), BigInt(0), BigInt(5000)), { originalAmount: BigInt(35000), discountAmount: BigInt(5000), finalAmount: BigInt(30000) });
  assert.deepEqual(calculateReferralVipPrice(BigInt(35000), BigInt(10000), BigInt(5000)), { originalAmount: BigInt(45000), discountAmount: BigInt(5000), finalAmount: BigInt(40000) });
  assert.deepEqual(calculateReferralVipPrice(BigInt(35000), BigInt(60000), BigInt(5000)), { originalAmount: BigInt(95000), discountAmount: BigInt(5000), finalAmount: BigInt(90000) });
  assert.equal(calculateReferralVipPrice(BigInt(3000), BigInt(10000), BigInt(5000)).finalAmount, BigInt(10000));
});

test("referral code is name + event name + two-digit year", () => {
  const date = new Date("2027-03-01T00:00:00+07:00");
  assert.equal(buildReferralCode("Rifky Febrian", "NEO 2027", date), "RIFKYNEO27");
  assert.equal(buildReferralCode("M. Rifky Febrian", "NEO", date), "RIFKYNEO27");
  assert.equal(buildReferralCode("Rifky", "NEO 2027", date, 2), "RIFKY2NEO27");
  const long = buildReferralCode("Muhammadiyahsaputra", "National Education Olympiad 2027", date, 12);
  assert.ok(long.length <= 32 && long.endsWith("27") && /^[A-Z0-9]+$/.test(long), long);
  assert.ok(buildReferralCode("Al", "2027", date).length >= 5);
});

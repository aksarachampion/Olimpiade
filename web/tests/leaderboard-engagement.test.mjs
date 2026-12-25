import test from "node:test";
import assert from "node:assert/strict";
import { currentPrizeMonth, eligiblePrizeTier, LEADERBOARD_PRIZE_TIERS, prizeMonthLabel, rankByPoints, subjectWinnerBlock } from "../src/lib/leaderboard-prize.ts";

test("main prize boundaries do not overlap", () => {
  for (const count of [499, 999, 1499]) {
    const tier = eligiblePrizeTier(count);
    assert.equal(tier?.tier ?? null, count >= 1500 ? 1 : count >= 1000 ? 2 : count >= 500 ? 3 : null);
  }
  assert.equal(eligiblePrizeTier(500)?.tier, 3);
  assert.equal(eligiblePrizeTier(1000)?.tier, 2);
  assert.equal(eligiblePrizeTier(1500)?.tier, 1);
  assert.equal(LEADERBOARD_PRIZE_TIERS[0].minimumParticipants, 1500);
  assert.equal(LEADERBOARD_PRIZE_TIERS[1].minimumParticipants, 1000);
  assert.equal(LEADERBOARD_PRIZE_TIERS[2].minimumParticipants, 500);
});

test("invalid participant counts do not qualify", () => {
  assert.equal(eligiblePrizeTier(-1), null);
  assert.equal(eligiblePrizeTier(499.5), null);
  assert.equal(eligiblePrizeTier(499), null);
});

test("prize month follows Jakarta time", () => {
  assert.equal(currentPrizeMonth(new Date("2026-12-31T16:59:59Z")), "2026-12");
  assert.equal(currentPrizeMonth(new Date("2026-12-31T17:00:00Z")), "2027-01");
  assert.equal(prizeMonthLabel("2026-12"), "Desember 2026");
});

test("equal loyalty points share a rank", () => {
  assert.deepEqual(rankByPoints([{ points: 9 }, { points: 9 }, { points: 4 }]).map((r) => r.rank), [1, 1, 3]);
});

test("main prize only goes to a rank 1 VIP participant", () => {
  assert.equal(subjectWinnerBlock(1, "VIP"), null);
  assert.ok(subjectWinnerBlock(2, "VIP"));
  assert.ok(subjectWinnerBlock(1, "FREE"));
});

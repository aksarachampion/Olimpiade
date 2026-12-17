import test from "node:test";
import assert from "node:assert/strict";
import { eligiblePrizeTier, LEADERBOARD_PRIZE_TIERS } from "../src/lib/leaderboard-prize.ts";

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

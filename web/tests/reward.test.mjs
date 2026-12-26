import test from "node:test";
import assert from "node:assert/strict";
import { bigRewardCandidates, canWin, defaultAchievement, mainRewardCandidates, targetReached } from "../src/lib/reward.ts";

const win = (subjectId, extra = {}) => ({
  userId: "a", registrationType: "VIP", registrationActive: true, rank: 1, competitionId: "e1", competitionSubjectId: `cs-${subjectId}`,
  subjectId, levelId: "SD", accountLevelId: "SD", participants: 1000, ...extra,
});
const main = { minimumParticipants: 1000, minimumWins: 3, educationLevelId: "SD", competitionId: null };

test("big reward opens exactly at the target", () => {
  assert.equal(targetReached(1499, 1500), false);
  assert.equal(targetReached(1500, 1500), true);
});

test("only an active VIP at rank 1 can win", () => {
  assert.equal(canWin(win("mtk")), true);
  assert.equal(canWin(win("mtk", { registrationType: "FREE" })), false);
  assert.equal(canWin(win("mtk", { rank: 2 })), false);
  assert.equal(canWin(win("mtk", { registrationActive: false })), false);
});

test("one big reward yields a candidate per qualifying leaderboard", () => {
  const rows = [win("mtk", { participants: 1500 }), win("ipa", { userId: "b", participants: 1600 }), win("bin", { participants: 1499 })];
  assert.deepEqual(bigRewardCandidates(rows, { minimumParticipants: 1500, competitionId: null }).map((c) => c.subjectId), ["mtk", "ipa"]);
  assert.equal(bigRewardCandidates(rows, { minimumParticipants: 1500, competitionId: "e2" }).length, 0);
});

test("main reward needs three valid wins", () => {
  assert.equal(mainRewardCandidates([win("mtk"), win("ipa")], main).length, 0);
  assert.equal(mainRewardCandidates([win("mtk"), win("ipa"), win("bin")], main)[0].wins.length, 3);
  assert.equal(mainRewardCandidates([win("mtk"), win("ipa"), win("bin", { participants: 999 })], main).length, 0);
  assert.equal(mainRewardCandidates([win("mtk"), win("ipa"), win("bin", { rank: 2 })], main).length, 0);
  assert.equal(mainRewardCandidates([win("mtk"), win("ipa"), win("ipa")], main).length, 0);
});

test("main reward wins are not combined across levels, events, or people", () => {
  for (const extra of [{ levelId: "SMP" }, { accountLevelId: "SMP" }, { competitionId: "e2" }, { userId: "b" }]) {
    assert.equal(mainRewardCandidates([win("mtk"), win("ipa"), win("bin", extra)], main).length, 0);
  }
});

test("default achievement text lists the won subjects", () => {
  assert.equal(defaultAchievement("BIG", ["Matematika"]), "Juara 1 Matematika");
  assert.equal(defaultAchievement("MAIN", ["IPA", "IPS", "Matematika"]), "Juara 1 di 3 mata pelajaran: IPA, IPS dan Matematika");
});

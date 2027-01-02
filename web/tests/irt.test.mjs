import assert from "node:assert/strict";
import test from "node:test";
import { calibrate2pl, estimateAbility, irtProbability, thetaToScore } from "../src/lib/irt-2pl.ts";

/** Acak ber-seed agar simulasi selalu sama. */
function rng(seed) {
  let s = seed >>> 0;
  const uniform = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(uniform() || 1e-12)) * Math.cos(2 * Math.PI * uniform());
  return { uniform, normal };
}

function simulate(persons, items, seed) {
  const { uniform, normal } = rng(seed);
  const truth = Array.from({ length: items }, (_, j) => ({ a: 0.7 + 1.3 * uniform(), b: -2 + (4 * j) / (items - 1) }));
  const thetas = Array.from({ length: persons }, normal);
  const matrix = thetas.map((t) => truth.map((i) => (uniform() < irtProbability(t, i.a, i.b) ? 1 : 0)));
  return { truth, thetas, matrix };
}

const corr = (x, y) => {
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = y.reduce((a, b) => a + b, 0) / y.length;
  const cov = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0);
  return cov / Math.sqrt(x.reduce((s, v) => s + (v - mx) ** 2, 0) * y.reduce((s, v) => s + (v - my) ** 2, 0));
};
const rmse = (x, y) => Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / x.length);

test("IRT 2PL: rumus peluang", () => {
  assert.equal(irtProbability(0.5, 1.2, 0.5), 0.5);
  assert.ok(Math.abs(irtProbability(1, 2, 0) - 1 / (1 + Math.exp(-2))) < 1e-12);
});

test("IRT 2PL: parameter dan kemampuan pulih dari data simulasi", () => {
  const { truth, thetas, matrix } = simulate(1500, 30, 11);
  const result = calibrate2pl(matrix, 30);
  assert.equal(result.viable, true, result.reasons.join(" "));
  const a = result.items.map((i) => i.a);
  const b = result.items.map((i) => i.b);
  assert.ok(corr(b, truth.map((i) => i.b)) > 0.98);
  assert.ok(rmse(b, truth.map((i) => i.b)) < 0.2, `RMSE b ${rmse(b, truth.map((i) => i.b))}`);
  assert.ok(corr(a, truth.map((i) => i.a)) > 0.85);
  assert.ok(rmse(a, truth.map((i) => i.a)) < 0.2, `RMSE a ${rmse(a, truth.map((i) => i.a))}`);
  const estimated = matrix.map((row) => estimateAbility(row, result.items).theta);
  assert.ok(corr(estimated, thetas) > 0.88);
});

test("IRT 2PL: skor mengikuti pola respons, bukan persentase benar", () => {
  const items = [
    { a: 0.5, b: -1, status: "OK" },
    { a: 2, b: 1, status: "OK" },
  ];
  const easyOnly = estimateAbility([1, 0], items).theta;
  const hardOnly = estimateAbility([0, 1], items).theta;
  assert.ok(hardOnly > easyOnly);
  assert.ok(estimateAbility([1, 1], items).theta > hardOnly);
  assert.ok(estimateAbility([0, 0], items).theta < easyOnly);
  assert.equal(thetaToScore(0), 500);
  assert.equal(thetaToScore(1.5), 650);
});

test("IRT 2PL: data sedikit dinyatakan tidak layak tanpa parameter", () => {
  const { matrix } = simulate(20, 10, 3);
  const result = calibrate2pl(matrix, 10);
  assert.equal(result.viable, false);
  assert.ok(result.reasons.length > 0);
  assert.ok(result.items.every((i) => i.a === null && i.b === null));
});

test("IRT 2PL: butir tanpa variasi dikeluarkan; respons kosong tidak dihitung", () => {
  const { matrix } = simulate(400, 20, 5);
  for (const row of matrix) row[0] = 1;
  matrix.push(new Array(20).fill(null));
  const result = calibrate2pl(matrix, 20);
  assert.equal(result.respondents, 400);
  assert.equal(result.items[0].status, "NO_VARIANCE");
  assert.equal(result.items[0].a, null);
  assert.deepEqual(calibrate2pl(matrix, 20), result);
});

/**
 * Mesin IRT 2PL, terpisah dari penilaian Bobot Soal. Murni TypeScript tanpa dependensi.
 *
 *   P(X=1 | θ) = 1 / (1 + exp(-a(θ - b)))
 *
 * - Kalibrasi butir: Marginal Maximum Likelihood dengan EM (Bock–Aitkin), θ ~ N(0,1),
 *   ditambah prior lemah pada ln a dan intersep agar estimasi tidak lari pada sampel terbatas.
 * - Kemampuan peserta: EAP (rata-rata posterior) dari pola respons; galat baku = simpangan posterior.
 * - Bila data tidak memadai, hasilnya "tidak layak" beserta alasannya; skor tidak dibuat.
 */

export const IRT_ALGORITHM_VERSION = "2PL-MMAP-EM-1.0";

/** 1 = benar, 0 = salah, null = tidak ada data (tidak masuk likelihood). */
export type IrtResponse = 0 | 1 | null;

export type IrtItemStatus = "OK" | "INSUFFICIENT_RESPONSES" | "NO_VARIANCE" | "LOW_DISCRIMINATION" | "UNSTABLE";

export type IrtItemEstimate = {
  a: number | null;
  b: number | null;
  seA: number | null;
  seB: number | null;
  responses: number;
  correct: number;
  status: IrtItemStatus;
};

export type IrtCalibration = {
  viable: boolean;
  /** Alasan tidak layak (kosong bila layak). */
  reasons: string[];
  respondents: number;
  converged: boolean;
  iterations: number;
  items: IrtItemEstimate[];
};

export type IrtOptions = {
  /** Minimal peserta dengan setidaknya satu respons. */
  minRespondents: number;
  /** Minimal jawaban benar DAN salah per butir. */
  minPerCategory: number;
  /** Porsi minimal butir yang parameternya stabil. */
  minUsableShare: number;
  maxIterations: number;
  tolerance: number;
};

export const IRT_DEFAULT_OPTIONS: IrtOptions = {
  minRespondents: 100,
  minPerCategory: 5,
  minUsableShare: 0.8,
  maxIterations: 500,
  tolerance: 1e-3,
};

const LIMITS = { minA: 0.2, maxA: 4, maxAbsB: 5, maxSeA: 0.75, maxSeB: 1.25 };
const PRIOR = { logASd: 0.5, interceptSd: 2 };

const QUADRATURE = (() => {
  const count = 61;
  const nodes = Array.from({ length: count }, (_, i) => -6 + (12 * i) / (count - 1));
  const raw = nodes.map((t) => Math.exp(-0.5 * t * t));
  const total = raw.reduce((s, v) => s + v, 0);
  return { nodes, weights: raw.map((v) => v / total) };
})();

export function irtProbability(theta: number, a: number, b: number) {
  return 1 / (1 + Math.exp(-a * (theta - b)));
}

type Params = { a: number; b: number };

/** Posterior θ pada titik kuadratur untuk satu pola respons. */
function posterior(responses: readonly IrtResponse[], params: readonly (Params | null)[]) {
  const { nodes, weights } = QUADRATURE;
  const logs = nodes.map((theta, q) => {
    let log = Math.log(weights[q]!);
    for (let j = 0; j < params.length; j++) {
      const item = params[j];
      const x = responses[j];
      if (!item || x === null || x === undefined) continue;
      const z = item.a * (theta - item.b);
      // ln P dan ln(1-P) yang stabil secara numerik.
      const logP = z > 0 ? -Math.log1p(Math.exp(-z)) : z - Math.log1p(Math.exp(z));
      log += x === 1 ? logP : logP - z;
    }
    return log;
  });
  const max = Math.max(...logs);
  const raw = logs.map((v) => Math.exp(v - max));
  const total = raw.reduce((s, v) => s + v, 0);
  return raw.map((v) => v / total);
}

/** Informasi (matriks 2×2) & gradien untuk (α = ln a, d), logit = a·θ + d. */
function itemStep(alpha: number, d: number, n: number[], r: number[]) {
  const a = Math.exp(alpha);
  let gAlpha = -alpha / PRIOR.logASd ** 2;
  let gD = -d / PRIOR.interceptSd ** 2;
  let iAA = 1 / PRIOR.logASd ** 2;
  let iDD = 1 / PRIOR.interceptSd ** 2;
  let iAD = 0;
  for (let q = 0; q < QUADRATURE.nodes.length; q++) {
    const theta = QUADRATURE.nodes[q]!;
    const p = 1 / (1 + Math.exp(-(a * theta + d)));
    const residual = r[q]! - n[q]! * p;
    const weight = n[q]! * p * (1 - p);
    const dAlpha = a * theta;
    gAlpha += residual * dAlpha;
    gD += residual;
    iAA += weight * dAlpha * dAlpha;
    iDD += weight;
    iAD += weight * dAlpha;
  }
  const det = iAA * iDD - iAD * iAD;
  return { gAlpha, gD, iAA, iDD, iAD, det };
}

/**
 * Kalibrasi butir dari respons peserta satu event-mapel.
 * `matrix[p][j]` = respons peserta p pada butir j.
 */
export function calibrate2pl(matrix: readonly (readonly IrtResponse[])[], itemCount: number, options: Partial<IrtOptions> = {}): IrtCalibration {
  const opt = { ...IRT_DEFAULT_OPTIONS, ...options };
  const persons = matrix.filter((row) => row.some((x) => x !== null && x !== undefined));
  const respondents = persons.length;

  const stats = Array.from({ length: itemCount }, (_, j) => {
    let responses = 0;
    let correct = 0;
    for (const row of persons) {
      const x = row[j];
      if (x === null || x === undefined) continue;
      responses++;
      correct += x;
    }
    return { responses, correct };
  });
  const screened: IrtItemStatus[] = stats.map((s) =>
    s.responses < Math.max(opt.minRespondents / 2, 2 * opt.minPerCategory)
      ? "INSUFFICIENT_RESPONSES"
      : s.correct < opt.minPerCategory || s.responses - s.correct < opt.minPerCategory
        ? "NO_VARIANCE"
        : "OK",
  );
  const empty = (status: IrtItemStatus, j: number): IrtItemEstimate => ({ a: null, b: null, seA: null, seB: null, ...stats[j]!, status });

  if (respondents < opt.minRespondents || itemCount === 0) {
    return {
      viable: false,
      reasons: [`Responden ${respondents}, minimal ${opt.minRespondents}.`],
      respondents,
      converged: false,
      iterations: 0,
      items: screened.map((s, j) => empty(s === "OK" ? "INSUFFICIENT_RESPONSES" : s, j)),
    };
  }

  const active = screened.map((s) => s === "OK");
  const alpha = new Array<number>(itemCount).fill(0);
  const d = stats.map((s) => {
    const p = (s.correct + 0.5) / (s.responses + 1);
    return Math.log(p / (1 - p));
  });
  const toParams = () => alpha.map((al, j) => (active[j] ? { a: Math.exp(al), b: -d[j]! / Math.exp(al) } : null));

  const Q = QUADRATURE.nodes.length;
  const expected = () => {
    const n = Array.from({ length: itemCount }, () => new Array<number>(Q).fill(0));
    const r = Array.from({ length: itemCount }, () => new Array<number>(Q).fill(0));
    const params = toParams();
    for (const row of persons) {
      const post = posterior(row, params);
      for (let j = 0; j < itemCount; j++) {
        const x = row[j];
        if (!active[j] || x === null || x === undefined) continue;
        for (let q = 0; q < Q; q++) {
          n[j]![q]! += post[q]!;
          if (x === 1) r[j]![q]! += post[q]!;
        }
      }
    }
    return { n, r };
  };

  let converged = false;
  let iterations = 0;
  while (!converged && iterations < opt.maxIterations) {
    iterations++;
    const { n, r } = expected();
    let change = 0;
    for (let j = 0; j < itemCount; j++) {
      if (!active[j]) continue;
      const before = [alpha[j]!, d[j]!];
      for (let step = 0; step < 5; step++) {
        const s = itemStep(alpha[j]!, d[j]!, n[j]!, r[j]!);
        if (!(s.det > 1e-9)) break;
        const clamp = (v: number) => Math.max(-0.5, Math.min(0.5, v));
        alpha[j] = Math.max(-4, Math.min(2, alpha[j]! + clamp((s.iDD * s.gAlpha - s.iAD * s.gD) / s.det)));
        d[j] = Math.max(-15, Math.min(15, d[j]! + clamp((s.iAA * s.gD - s.iAD * s.gAlpha) / s.det)));
      }
      change = Math.max(change, Math.abs(alpha[j]! - before[0]!), Math.abs(d[j]! - before[1]!));
    }
    converged = change < opt.tolerance;
  }

  const { n, r } = expected();
  const items: IrtItemEstimate[] = screened.map((status, j) => {
    if (status !== "OK") return empty(status, j);
    const s = itemStep(alpha[j]!, d[j]!, n[j]!, r[j]!);
    const a = Math.exp(alpha[j]!);
    const b = -d[j]! / a;
    const varAlpha = s.iDD / s.det;
    const varD = s.iAA / s.det;
    const cov = -s.iAD / s.det;
    const seA = a * Math.sqrt(varAlpha);
    // Metode delta untuk b = -d/a.
    const seB = Math.sqrt(Math.max(0, varD / (a * a) + (b * b) * varAlpha + (2 * b * cov) / a));
    const finalStatus: IrtItemStatus =
      a < LIMITS.minA
        ? "LOW_DISCRIMINATION"
        : a > LIMITS.maxA || Math.abs(b) > LIMITS.maxAbsB || !(seA <= LIMITS.maxSeA) || !(seB <= LIMITS.maxSeB)
          ? "UNSTABLE"
          : "OK";
    return { a, b, seA, seB, ...stats[j]!, status: finalStatus };
  });

  const usable = items.filter((i) => i.status === "OK").length;
  const required = Math.ceil(itemCount * opt.minUsableShare);
  const reasons: string[] = [];
  if (!converged) reasons.push(`Estimasi tidak konvergen dalam ${opt.maxIterations} iterasi.`);
  if (usable < required) reasons.push(`Butir stabil ${usable} dari ${itemCount}, minimal ${required}.`);
  return { viable: reasons.length === 0, reasons, respondents, converged, iterations, items };
}

export type IrtAbility = { theta: number; se: number };

/** Estimasi EAP; butir yang tidak stabil (status ≠ OK) tidak dipakai. */
export function estimateAbility(responses: readonly IrtResponse[], items: readonly Pick<IrtItemEstimate, "a" | "b" | "status">[]): IrtAbility {
  const params = items.map((i) => (i.status === "OK" && i.a !== null && i.b !== null ? { a: i.a, b: i.b } : null));
  const post = posterior(responses, params);
  const theta = post.reduce((s, w, q) => s + w * QUADRATURE.nodes[q]!, 0);
  const variance = post.reduce((s, w, q) => s + w * (QUADRATURE.nodes[q]! - theta) ** 2, 0);
  return { theta, se: Math.sqrt(variance) };
}

/**
 * Konversi tampilan: skor = 500 + 100·θ. Linear dan tetap (tidak dinormalisasi terhadap peserta event),
 * sehingga 500 = rata-rata skala dan 100 = satu simpangan baku. θ mentah tetap disimpan.
 */
export function thetaToScore(theta: number) {
  return 500 + 100 * theta;
}

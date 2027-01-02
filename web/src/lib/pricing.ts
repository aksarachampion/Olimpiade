/**
 * Harga pendaftaran VIP (dipakai bersama oleh server & tampilan).
 *
 *   total = harga dasar + max(0, jumlah mapel − mapel termasuk) × harga per mapel tambahan
 *
 * Contoh default: dasar Rp35.000 (termasuk 5 mapel), tambahan Rp10.000/mapel
 *   1–5 mapel → 35.000 · 6 mapel → 40.000 · 10 mapel → 80.000
 */
export type VipPricing = {
  vipPrice: number;
  vipIncludedSubjects: number;
  vipExtraSubjectPrice: number;
};

export type VipPriceBreakdown = {
  base: number;
  includedSubjects: number;
  extraSubjects: number;
  extraUnitPrice: number;
  extraTotal: number;
  total: number;
};

export function vipPriceBreakdown(subjectCount: number, p: VipPricing): VipPriceBreakdown {
  const included = Math.max(0, p.vipIncludedSubjects);
  const extraSubjects = Math.max(0, subjectCount - included);
  const extraTotal = extraSubjects * p.vipExtraSubjectPrice;
  return {
    base: p.vipPrice,
    includedSubjects: included,
    extraSubjects,
    extraUnitPrice: p.vipExtraSubjectPrice,
    extraTotal,
    total: p.vipPrice + extraTotal,
  };
}

export function vipTotal(subjectCount: number, p: VipPricing): number {
  return vipPriceBreakdown(subjectCount, p).total;
}

/** Total jalur Gratis: lima mapel awal bernilai nol, mapel setelahnya berbayar. */
export function freeTotal(subjectCount: number, includedSubjects = 5, extraSubjectPrice = 10_000): number {
  return Math.max(0, subjectCount - Math.max(0, includedSubjects)) * extraSubjectPrice;
}

/**
 * Biaya menambah mapel setelah pendaftaran VIP aktif = selisih total baru − total lama.
 * Contoh (termasuk 5): punya 3, tambah 2 → Rp0 · punya 5, tambah 1 → Rp10.000.
 */
export function vipAddonPrice(currentCount: number, addCount: number, p: VipPricing): number {
  return vipTotal(currentCount + addCount, p) - vipTotal(currentCount, p);
}

export type AffiliateTier = { minimumReferrals: number; maximumReferrals: number | null; amount: string };

function applicable<T extends AffiliateTier>(count: number, tiers: T[]) {
  return tiers.find((tier) => count >= tier.minimumReferrals && (tier.maximumReferrals === null || count <= tier.maximumReferrals));
}

/** Fee tetap pada tier tertinggi dan bonus tier tertinggi dikalikan seluruh referral valid. */
export function calculateAffiliateEarnings(count: number, feeTiers: AffiliateTier[], bonusTiers: AffiliateTier[]) {
  const fee = count > 0 ? BigInt(applicable(count, feeTiers)?.amount ?? "0") : BigInt(0);
  const bonusPerReferral = count > 0 ? BigInt(applicable(count, bonusTiers)?.amount ?? "0") : BigInt(0);
  const bonus = BigInt(count) * bonusPerReferral;
  return { feeAmount: fee.toString(), bonusPerReferral: bonusPerReferral.toString(), bonusAmount: bonus.toString(), totalAmount: (fee + bonus).toString() };
}

/** Diskon selalu dibatasi ke harga dasar; biaya mapel tambahan tidak pernah terpotong. */
export function calculateReferralVipPrice(basePrice: bigint, extraPrice: bigint, configuredDiscount: bigint) {
  const originalAmount = basePrice + extraPrice;
  const discountAmount = configuredDiscount < basePrice ? configuredDiscount : basePrice;
  return { originalAmount, discountAmount, finalAmount: originalAmount - discountAmount };
}

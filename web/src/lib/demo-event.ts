/**
 * Event DEMO untuk pengujian pembayaran. Ditandai lewat slug (tanpa kolom baru di database).
 * Event ini tidak pernah dipilih sebagai event default dan tidak boleh ditampilkan sebagai
 * kompetisi resmi. Simulasi pembayaran hanya aktif di luar production.
 */
export const DEMO_SLUG_PREFIX = "demo-payment-";
export const DEMO_COMPETITION_SLUG = "demo-payment-test";
export const DEMO_EVENT_NAME = "Aksara Champion - DEMO PAYMENT TEST";
export const DEMO_EVENT_LABEL = "DEMO / KHUSUS PENGUJIAN";

export function isDemoCompetitionSlug(slug: string | null | undefined) {
  return !!slug && slug.startsWith(DEMO_SLUG_PREFIX);
}

/** Filter Prisma: sembunyikan event DEMO dari pemilihan event default. */
export const excludeDemoCompetitions = { NOT: { slug: { startsWith: DEMO_SLUG_PREFIX } } } as const;

/** Simulasi pembayaran DEMO: hanya di luar production. */
export function demoSimulationAllowed() {
  return process.env.NODE_ENV !== "production";
}

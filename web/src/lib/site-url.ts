/**
 * URL publik website untuk metadata (metadataBase, sitemap, robots).
 * Dibaca dari APP_URL; bila kosong/tidak valid jatuh ke localhost agar build dan dev tetap jalan.
 */
export function getSiteUrl(): URL {
  const raw = process.env.APP_URL?.trim();
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // APP_URL tidak valid: pakai fallback di bawah.
    }
  }
  return new URL(`http://localhost:${process.env.PORT ?? "3000"}`);
}

/** Gabungkan path dengan URL publik, tanpa garis miring ganda. */
export function absoluteUrl(path: string): string {
  return new URL(path, getSiteUrl()).toString();
}

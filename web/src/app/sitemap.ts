import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site-url";
import { LEGAL_PATHS } from "@/lib/legal";

// Hanya halaman publik. Halaman peserta/admin/ujian butuh login dan diblokir di robots.ts.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl("/register"), changeFrequency: "monthly", priority: 0.8 },
    { url: absoluteUrl("/login"), changeFrequency: "yearly", priority: 0.5 },
    { url: absoluteUrl("/verifikasi-sertifikat"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl(LEGAL_PATHS.terms), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl(LEGAL_PATHS.privacy), changeFrequency: "yearly", priority: 0.3 },
  ];
}

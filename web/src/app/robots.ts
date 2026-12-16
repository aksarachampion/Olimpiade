import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site-url";

/**
 * Halaman privat yang tidak boleh dirayapi: panel admin, API, ruang ujian, demo,
 * dan seluruh halaman peserta yang butuh login (lihat juga matcher di src/proxy.ts).
 */
const PRIVATE_PATHS = [
  "/admin",
  "/api/",
  "/ujian",
  "/demo",
  "/lupa-password",
  "/beranda",
  "/event",
  "/kompetisi",
  "/pembayaran",
  "/twibbon",
  "/hasil",
  "/merchandise",
  "/loyalti",
  "/leaderboard",
  "/sertifikat",
  "/pengumuman",
  "/notifikasi",
  "/profil",
  "/pengaturan",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/syarat-ketentuan", "/kebijakan-privasi", "/verifikasi-sertifikat"],
      disallow: PRIVATE_PATHS,
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}

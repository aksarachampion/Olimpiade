import "server-only";
import { z } from "zod";

// Validasi environment variable saat server start; gagal cepat jika ada yang kurang.
const schema = z
  .object({
    DATABASE_URL: z.string().url(),
    // Redis belum digunakan oleh modul aplikasi. Jika nanti diaktifkan,
    // nilai yang diberikan tetap harus berupa URL valid.
    REDIS_URL: z.string().url().optional(),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    /** URL publik website, untuk tautan di email & QR sertifikat. */
    APP_URL: z.string().url().default("http://localhost:3000"),
    /** Adapter pembayaran aktif. Tanpa konfigurasi, operasi pembayaran dinonaktifkan. */
    PAYMENT_PROVIDER: z.enum(["MOCK", "MIDTRANS", "XENDIT", "DANA"]).optional(),
    /** Rahasia untuk memverifikasi tanda tangan webhook provider. */
    PAYMENT_WEBHOOK_SECRET: z.string().min(16).optional(),
    /** Kunci API provider (server key). */
    PAYMENT_SERVER_KEY: z.string().optional(),
    /** Token untuk memanggil endpoint job terjadwal (/api/jobs/*). */
    CRON_SECRET: z.string().min(16).optional(),
    /** API server-side Resend untuk email OTP. */
    RESEND_API_KEY: z.string().min(1).optional(),
    /** Sender email/identity yang digunakan Resend, mis. Aksara Champion <noreply@domain.id>. */
    RESEND_FROM_EMAIL: z.string().min(3).optional(),
  })
  .refine((v) => v.NODE_ENV !== "production" || v.PAYMENT_PROVIDER !== "MOCK", {
    message: "PAYMENT_PROVIDER=MOCK tidak boleh dipakai di produksi",
    path: ["PAYMENT_PROVIDER"],
  });

export const env = schema.parse(process.env);

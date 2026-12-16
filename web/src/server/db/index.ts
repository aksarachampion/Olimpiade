import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

// Satu instance PrismaClient per proses. Di mode dev, simpan di globalThis
// supaya hot reload tidak membuka koneksi baru terus-menerus.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  // Pool kecil per instance; di produksi koneksi melewati PgBouncer.
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, max: 10 });
  // Batas waktu transaksi bawaan Prisma hanya 5 detik. Di produksi database berada di server
  // lain (tiap query ±50–250 ms), sedangkan alur seperti verifikasi pembayaran menjalankan
  // ±20 query dalam satu transaksi, jadi bisa melewati 5 detik dan gagal dengan error 500.
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 10_000, timeout: 30_000 } });
}

export const db = globalForPrisma.prisma ?? createClient();

if (env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/** Klien di dalam db.$transaction(async (tx) => ...). */
export type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

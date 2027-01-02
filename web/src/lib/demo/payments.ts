"use client";

import { useSyncExternalStore } from "react";
import { addSubjects } from "./added-subjects";

/**
 * DEMO: riwayat pembayaran peserta, disimpan di localStorage.
 * Versi asli: payments/service.ts → listMyPayments (status dari webhook + inquiry gateway).
 */
export type DemoPaymentStatus = "PENDING" | "PAID" | "EXPIRED" | "CANCELLED";
export type DemoPayment = {
  id: string;
  invoice: string;
  reference: string;
  purpose: "REGISTRATION" | "SUBJECT_ADDON";
  amount: number;
  subjects: string[];
  status: DemoPaymentStatus;
  createdAt: string;
  expiresAt: string;
  paidAt?: string;
};

const KEY = "ac-demo-payments";
const EXPIRY_MINUTES = 60;
const listeners = new Set<() => void>();
const EMPTY: DemoPayment[] = [];
let cache: { raw: string | null; value: DemoPayment[] } = { raw: null, value: EMPTY };

/** Pembayaran pendaftaran VIP awal (5 mapel, Rp35.000) — sudah lunas. */
export const INITIAL_PAYMENT: DemoPayment = {
  id: "pay-reg",
  invoice: "AC/INV/202612/K7Q2MX",
  reference: "AC-202612-8F3K2Q9X1M",
  purpose: "REGISTRATION",
  amount: 30000,
  subjects: ["Matematika", "Fisika", "Kimia", "Biologi", "Bahasa Inggris"],
  status: "PAID",
  createdAt: "2026-12-03T19:02:00+07:00",
  expiresAt: "2026-12-03T20:02:00+07:00",
  paidAt: "2026-12-03T19:04:31+07:00",
};

function read(): DemoPayment[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    value = Array.isArray(parsed) ? parsed : EMPTY;
  } catch {}
  cache = { raw, value };
  return value;
}

function write(list: DemoPayment[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Status efektif: tagihan PENDING yang lewat batas waktu dianggap kedaluwarsa. */
export function effectiveStatus(p: DemoPayment, now = Date.now()): DemoPaymentStatus {
  return p.status === "PENDING" && new Date(p.expiresAt).getTime() < now ? "EXPIRED" : p.status;
}

/** Semua pembayaran (terbaru dulu), termasuk pembayaran pendaftaran awal. */
export function useDemoPayments() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);
  return [...list, INITIAL_PAYMENT];
}

const code = (n: number) =>
  Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/** Buat tagihan tambah mapel (tagihan tambah mapel lain yang masih menunggu dibatalkan). */
export function createAddonPayment(subjects: string[], amount: number): DemoPayment {
  const now = new Date();
  const p: DemoPayment = {
    id: `pay-${now.getTime()}`,
    invoice: `AC/INV/202612/${code(6)}`,
    reference: `AC-202612-${code(10)}`,
    purpose: "SUBJECT_ADDON",
    amount,
    subjects,
    status: "PENDING",
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + EXPIRY_MINUTES * 60_000).toISOString(),
  };
  const rest = read().map((x) =>
    x.purpose === "SUBJECT_ADDON" && effectiveStatus(x) === "PENDING" ? { ...x, status: "CANCELLED" as const } : x,
  );
  write([p, ...rest]);
  return p;
}

/**
 * Simulasi "cek status ke gateway": di demo selalu dinyatakan lunas.
 * Asli: status PAID hanya dari webhook bertanda tangan + inquiry ke provider.
 */
export function confirmDemoPayment(id: string): DemoPayment | null {
  const list = read();
  const p = list.find((x) => x.id === id);
  if (!p || effectiveStatus(p) !== "PENDING") return null;
  const paid = { ...p, status: "PAID" as const, paidAt: new Date().toISOString() };
  write(list.map((x) => (x.id === id ? paid : x)));
  if (paid.purpose === "SUBJECT_ADDON") addSubjects(paid.subjects);
  return paid;
}

export function resetDemoPayments() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

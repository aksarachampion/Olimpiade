"use client";

import { useSyncExternalStore } from "react";

/**
 * DEMO: mapel tambahan yang sudah "dibayar", disimpan di localStorage supaya
 * langsung muncul di halaman lain (Pilih Event, Kompetisi Saya) tanpa backend.
 * Versi asli: registration_subjects (added_by_payment_id) dari database.
 */
const KEY = "ac-demo-added-subjects";
const EMPTY: string[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: string[] } = { raw: null, value: EMPTY };

function read(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    value = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : EMPTY;
  } catch {}
  cache = { raw, value };
  return value;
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

export function useAddedSubjects() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function addSubjects(names: string[]) {
  const next = [...new Set([...read(), ...names])];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

/** Reset demo (tombol kecil di kartu Tambah mapel). */
export function resetAddedSubjects() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

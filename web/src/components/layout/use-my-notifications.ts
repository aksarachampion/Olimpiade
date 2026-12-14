"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Notifikasi in-app milik pengguna (dari /api/notifications).
 * Satu store bersama untuk lonceng di bar atas, badge sidebar, dan halaman Notifikasi,
 * supaya status "sudah dibaca" langsung sinkron di semua tempat.
 */

export type MyNotification = {
  id: string;
  templateCode: string;
  title: string;
  body: string;
  linkUrl: string | null;
  readAt: string | null;
  createdAt: string;
};

type State = {
  status: "idle" | "loading" | "ready" | "error";
  items: MyNotification[];
  unread: number;
};

const EMPTY: State = { status: "idle", items: [], unread: 0 };
let state: State = EMPTY;
let inflight: Promise<void> | null = null;
let lastFetch = 0;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function refreshNotifications() {
  if (inflight) return inflight;
  if (state.status === "idle") set({ ...state, status: "loading" });
  inflight = fetch("/api/notifications", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { notifications: MyNotification[]; unread: number };
      set({ status: "ready", items: body.notifications, unread: body.unread });
    })
    .catch(() => set({ ...state, status: state.status === "ready" ? "ready" : "error" }))
    .finally(() => {
      inflight = null;
      lastFetch = Date.now();
    });
  return inflight;
}

async function post(payload: { id: string } | { all: true }) {
  try {
    const res = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(String(res.status));
  } catch {
    // Gagal tersimpan di server: muat ulang supaya tampilan kembali sesuai database.
    await refreshNotifications();
  }
}

export function markNotificationRead(id: string) {
  const target = state.items.find((n) => n.id === id);
  if (!target || target.readAt) return;
  const readAt = new Date().toISOString();
  set({
    ...state,
    items: state.items.map((n) => (n.id === id ? { ...n, readAt } : n)),
    unread: Math.max(0, state.unread - 1),
  });
  void post({ id });
}

export function markAllNotificationsRead() {
  if (state.unread === 0) return;
  const readAt = new Date().toISOString();
  set({ ...state, items: state.items.map((n) => (n.readAt ? n : { ...n, readAt })), unread: 0 });
  void post({ all: true });
}

const REFRESH_MS = 60_000;
const STALE_MS = 10_000;

// Satu timer bersama untuk semua komponen yang memakai hook ini.
let mounted = 0;
let timer: number | null = null;
const onFocus = () => {
  if (document.visibilityState === "visible" && Date.now() - lastFetch > STALE_MS) void refreshNotifications();
};

function start() {
  mounted += 1;
  if (state.status === "idle" || Date.now() - lastFetch > STALE_MS) void refreshNotifications();
  if (mounted > 1) return;
  timer = window.setInterval(() => {
    if (document.visibilityState === "visible") void refreshNotifications();
  }, REFRESH_MS);
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener("focus", onFocus);
}

function stop() {
  mounted -= 1;
  if (mounted > 0) return;
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onFocus);
  window.removeEventListener("focus", onFocus);
}

/** Ambil notifikasi saat dipasang, saat tab kembali fokus, dan tiap 60 detik. */
export function useMyNotifications() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  useEffect(() => {
    start();
    return stop;
  }, []);
  return snapshot;
}

/**
 * Draf wizard pendaftaran agar progres tidak hilang saat peserta keluar sebentar
 * (mis. membuat twibbon). Isian disimpan di sessionStorage, berkas bukti di IndexedDB
 * (File bisa disimpan langsung). Semua hanya di browser ini dan kedaluwarsa ±6 jam.
 */

export type DraftRegType = "FREE" | "VIP";
export type WizardDraft = {
  type: DraftRegType;
  step: 1 | 2 | 3;
  picked: string[];
  textValues: Record<string, string>;
  agreeFreeTerms: boolean;
  savedAt: number;
};

export const DRAFT_TTL_MS = 6 * 60 * 60 * 1000;
const DRAFT_PREFIX = "ac-daftar-draft:";
const DB_NAME = "ac-daftar-draft";
const STORE = "files";

const draftKey = (competitionId: string) => `${DRAFT_PREFIX}${competitionId}`;
const fresh = (savedAt: unknown) => typeof savedAt === "number" && Date.now() - savedAt < DRAFT_TTL_MS;

export function loadWizardDraft(competitionId: string): WizardDraft | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(competitionId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<WizardDraft>;
    if (!fresh(draft.savedAt) || (draft.type !== "FREE" && draft.type !== "VIP")) {
      window.sessionStorage.removeItem(draftKey(competitionId));
      return null;
    }
    return {
      type: draft.type,
      step: draft.step === 2 || draft.step === 3 ? draft.step : 1,
      picked: Array.isArray(draft.picked) ? draft.picked.filter((item): item is string => typeof item === "string") : [],
      textValues: draft.textValues && typeof draft.textValues === "object" ? draft.textValues : {},
      agreeFreeTerms: draft.agreeFreeTerms === true,
      savedAt: draft.savedAt as number,
    };
  } catch {
    return null;
  }
}

export function saveWizardDraft(competitionId: string, draft: Omit<WizardDraft, "savedAt">) {
  try {
    window.sessionStorage.setItem(draftKey(competitionId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch { /* penyimpanan penuh/diblokir: draf tidak disimpan */ }
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

type FileSlot = { competitionId: string; requirementId: string; files: File[]; savedAt: number };

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest | void, read?: (result: unknown) => T): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise<T | undefined>((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(read && request ? read(request.result) : undefined); };
      tx.onerror = () => { db.close(); resolve(undefined); };
      tx.onabort = () => { db.close(); resolve(undefined); };
    } catch {
      db.close();
      resolve(undefined);
    }
  });
}

/** Simpan (ganti) berkas bukti untuk satu syarat. Daftar kosong = hapus slot. */
export async function saveDraftFiles(competitionId: string, requirementId: string, files: File[]) {
  const key = `${competitionId}:${requirementId}`;
  await withStore("readwrite", (store) => {
    if (!files.length) store.delete(key);
    else store.put({ competitionId, requirementId, files, savedAt: Date.now() } satisfies FileSlot, key);
  });
}

/** Berkas bukti tersimpan per syarat untuk satu event (yang belum kedaluwarsa). */
export async function loadDraftFiles(competitionId: string): Promise<Record<string, File[]>> {
  const slots = await withStore("readonly", (store) => store.getAll(), (result) => result as FileSlot[]);
  const out: Record<string, File[]> = {};
  for (const slot of slots ?? []) {
    if (slot?.competitionId !== competitionId || !fresh(slot.savedAt) || !Array.isArray(slot.files)) continue;
    const files = slot.files.filter((file): file is File => file instanceof Blob && file.size > 0);
    if (files.length) out[slot.requirementId] = files;
  }
  return out;
}

/** Hapus draf isian dan semua berkas bukti untuk satu event (setelah berhasil dikirim). */
export async function clearWizardDraft(competitionId: string) {
  try { window.sessionStorage.removeItem(draftKey(competitionId)); } catch { /* abaikan */ }
  await withStore("readwrite", (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if ((cursor.value as FileSlot | undefined)?.competitionId === competitionId) cursor.delete();
      cursor.continue();
    };
  });
}

/** Hanya izinkan kembali ke halaman pendaftaran (cegah open redirect). */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  if (value !== "/event/daftar" && !value.startsWith("/event/daftar?")) return null;
  if (value.includes("\\") || /[\u0000-\u001f]/.test(value)) return null;
  return value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Tautan twibbon internal (/twibbon…) dibuka di tab yang sama dengan jalur kembali ke wizard. */
export function isInternalTwibbonUrl(href: string) {
  return href === "/twibbon" || href.startsWith("/twibbon?") || href.startsWith("/twibbon#");
}

export function twibbonReturnHref(competitionId: string, requirementId: string | undefined) {
  const back = `/event/daftar?eventId=${encodeURIComponent(competitionId)}&jenis=gratis&lanjut=1`;
  const params = new URLSearchParams({ kembali: back, eventId: competitionId });
  if (requirementId) params.set("syarat", requirementId);
  return `/twibbon?${params.toString()}`;
}

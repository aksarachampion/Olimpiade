/**
 * Klien kecil untuk route /api/admin/*. Error server berbentuk
 * `{ error: { code, message } }` (atau string lama) diubah menjadi Error
 * dengan pesan yang aman ditampilkan.
 */
export async function adminFetch<T>(url: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error;
    const message = typeof err === "string" ? err : err?.message;
    throw new Error(message || `Permintaan gagal (HTTP ${res.status}).`);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.");

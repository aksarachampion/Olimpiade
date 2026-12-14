/**
 * Baca body JSON dari fetch dengan aman. Server/proxy kadang membalas kosong atau teks
 * (mis. 413 dari Vercel, 500 tanpa body), dan `response.json()` lalu melempar
 * "JSON.parse: unexpected end of data" yang membingungkan peserta. Helper ini selalu
 * mengembalikan objek; bila body bukan JSON, pesan error yang ramah diisi otomatis.
 */
export type ApiBody = { error?: { code?: string; message?: string } } & Record<string, unknown>;

export async function readJson<T = ApiBody>(response: Response): Promise<T & ApiBody> {
  const text = await response.text().catch(() => "");
  if (text) {
    try {
      return JSON.parse(text) as T & ApiBody;
    } catch {
      /* bukan JSON: jatuh ke pesan umum di bawah */
    }
  }
  if (response.ok) return {} as T & ApiBody;
  const message =
    response.status === 413
      ? "Ukuran file terlalu besar. Pilih gambar di bawah 4 MB."
      : response.status === 401
        ? "Sesi berakhir. Silakan masuk lagi."
        : response.status >= 500
          ? "Server sedang bermasalah. Coba lagi beberapa saat."
          : "Permintaan gagal. Coba lagi.";
  return { error: { code: `HTTP_${response.status}`, message } } as T & ApiBody;
}

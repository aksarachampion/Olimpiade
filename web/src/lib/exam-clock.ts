/**
 * Perhitungan waktu ujian di sisi klien. Sumber kebenaran tetap WAKTU SERVER:
 * klien hanya menghitung selisih (offset) dari respons server lalu menampilkan hitung mundur.
 * Validasi akhir selalu dilakukan server (start, answers, submit).
 */

/** Selisih waktu server - waktu lokal saat respons diterima (ms). */
export function serverOffsetMs(serverNowIso: string, localNowMs: number) {
  return Date.parse(serverNowIso) - localNowMs;
}

/** Waktu server yang diperkirakan saat ini (ms). */
export function estimatedServerNowMs(localNowMs: number, offsetMs: number) {
  return localNowMs + offsetMs;
}

/** Sisa detik sampai deadline (dibulatkan ke atas, tidak negatif). */
export function remainingSeconds(deadlineIso: string, offsetMs: number, localNowMs: number) {
  const left = Date.parse(deadlineIso) - estimatedServerNowMs(localNowMs, offsetMs);
  return Math.max(0, Math.ceil(left / 1000));
}

/** Detik sampai waktu mulai (0 bila sudah dimulai). */
export function secondsUntil(startIso: string, offsetMs: number, localNowMs: number) {
  const left = Date.parse(startIso) - estimatedServerNowMs(localNowMs, offsetMs);
  return Math.max(0, Math.ceil(left / 1000));
}

/** Nomor urut klien yang selalu naik, agar server menerima jawaban terbaru (lihat clientSeq di saveAnswer). */
export function nextClientSeq(previous: number, nowMs: number) {
  return Math.max(previous + 1, Math.floor(nowMs));
}

/** Format HH:mm:ss untuk hitung mundur. */
export function formatClock(totalSeconds: number) {
  const s = Math.max(0, totalSeconds);
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

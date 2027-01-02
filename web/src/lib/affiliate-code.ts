/** Aturan kode referral Sobat Aksara: NAMA + NAMA EVENT + 2 digit tahun, mis. RIFKYNEO27. */

const MAX_LENGTH = 32;
const MIN_LENGTH = 5;

const clean = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Nama panggilan: kata pertama yang bukan singkatan/inisial (mis. "M. Rifky" → RIFKY). */
function firstName(fullName: string) {
  const words = fullName.trim().split(/\s+/).map(clean).filter(Boolean);
  return words.find((word) => word.length >= 3) ?? words[0] ?? "SOBAT";
}

/** Tahun pada nama event didahulukan; bila tidak ada, tahun pelaksanaan (WIB). */
function eventYear(eventName: string, eventDate: Date) {
  const inName = eventName.match(/20\d{2}/)?.[0];
  return inName ?? new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "Asia/Jakarta" }).format(eventDate);
}

/**
 * `attempt` mulai dari 1. Bila kode sudah dipakai orang lain, percobaan berikutnya
 * menyisipkan angka setelah nama (RIFKY2NEO27) supaya akhiran event+tahun tetap utuh.
 */
export function buildReferralCode(fullName: string, eventName: string, eventDate: Date, attempt = 1) {
  const number = attempt > 1 ? String(attempt) : "";
  const year = eventYear(eventName, eventDate).slice(-2);
  const name = firstName(fullName).slice(0, 14);
  const event = clean(eventName.replace(/20\d{2}/g, "")).slice(0, MAX_LENGTH - name.length - number.length - year.length);
  const code = `${name}${number}${event}${year}`;
  return code.length >= MIN_LENGTH ? code : `${code}${"AKSARA".slice(0, MIN_LENGTH - code.length)}`;
}

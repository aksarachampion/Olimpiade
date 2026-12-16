/**
 * Password sementara yang dibuat server saat panitia mereset password peserta atau membuat
 * akun staf. Mudah dibacakan/diketik dari WhatsApp: huruf/angka yang mirip (I, l, O, 0, 1)
 * dibuang dan dikelompokkan 4-4-4 dengan tanda hubung, mis. "Kp7m-Xr4t-Q9wz".
 * Selalu memenuhi aturan password pendaftaran (>= 10 karakter, huruf besar, huruf kecil, angka).
 * Keacakan: 12 simbol dari 56 karakter (~69 bit) memakai CSPRNG + rejection sampling.
 */
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const ALPHABET = UPPER + LOWER + DIGITS;

const GROUPS = 3;
const GROUP_SIZE = 4;

function randomIndex(max: number): number {
  // Tolak nilai di ujung rentang supaya setiap karakter berpeluang sama (tanpa bias modulo).
  const limit = 256 - (256 % max);
  const buf = new Uint8Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % max;
  }
}

export function generateTempPassword(): string {
  for (;;) {
    const chars = Array.from({ length: GROUPS * GROUP_SIZE }, () => ALPHABET[randomIndex(ALPHABET.length)]!);
    const plain = chars.join("");
    if (/[A-Z]/.test(plain) && /[a-z]/.test(plain) && /[0-9]/.test(plain)) {
      const groups: string[] = [];
      for (let i = 0; i < chars.length; i += GROUP_SIZE) groups.push(chars.slice(i, i + GROUP_SIZE).join(""));
      return groups.join("-");
    }
  }
}

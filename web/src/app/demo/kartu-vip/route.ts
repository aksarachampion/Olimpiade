import { getCurrentUser } from "@/server/auth/session";

// DEMO: artwork kartu VIP (SVG) untuk HoloCard. ?sisi=depan | belakang
// Nama diambil dari akun yang login. Font fallback sistem karena SVG sebagai
// gambar tidak dapat memuat webfont.

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

const FONT = "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";

function front(name: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="700" viewBox="0 0 500 700">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2B3052"/><stop offset="1" stop-color="#161930"/>
    </linearGradient>
    <linearGradient id="blue" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2F3FD9"/><stop offset="1" stop-color="#33A4FA"/>
    </linearGradient>
  </defs>
  <rect width="500" height="700" fill="url(#bg)"/>
  <circle cx="470" cy="60" r="190" fill="url(#blue)" opacity="0.55"/>
  <circle cx="40" cy="640" r="150" fill="url(#blue)" opacity="0.25"/>
  <rect x="34" y="34" width="54" height="54" rx="14" fill="#FFFFFF"/>
  <text x="61" y="70" font-family="${FONT}" font-size="22" font-weight="800" fill="#3A4EFB" text-anchor="middle">AC</text>
  <text x="104" y="58" font-family="${FONT}" font-size="20" font-weight="800" fill="#FFFFFF">Aksara</text>
  <text x="104" y="82" font-family="${FONT}" font-size="16" font-weight="600" fill="#DEE0ED">Champion</text>
  <rect x="34" y="196" width="66" height="50" rx="9" fill="#E3FF3B" opacity="0.9"/>
  <path d="M34 212h66M34 230h66M56 196v50M78 196v50" stroke="#252943" stroke-width="2" opacity="0.35"/>
  <text x="30" y="420" font-family="${FONT}" font-size="190" font-weight="800" fill="#E3FF3B" letter-spacing="-8">VIP</text>
  <text x="36" y="464" font-family="${FONT}" font-size="20" font-weight="700" fill="#FFFFFF" letter-spacing="4">MEMBER · DES 2026</text>
  <rect x="0" y="540" width="500" height="160" fill="#0F1226" opacity="0.55"/>
  <text x="36" y="586" font-family="${FONT}" font-size="14" font-weight="600" fill="#DEE0ED" letter-spacing="2">PEMEGANG KARTU</text>
  <text x="36" y="622" font-family="${FONT}" font-size="30" font-weight="800" fill="#FFFFFF">${esc(name.slice(0, 22))}</text>
  <text x="36" y="662" font-family="${FONT}" font-size="15" font-weight="600" fill="#E3FF3B" letter-spacing="2">AC-VIP-2026-0018</text>
  <text x="464" y="662" font-family="${FONT}" font-size="13" font-weight="700" fill="#DEE0ED" text-anchor="end">DEMO</text>
</svg>`;
}

function back() {
  // Pola kotak menyerupai kode QR (dekoratif, bukan QR asli).
  let cells = "";
  for (let r = 0; r < 11; r++)
    for (let c = 0; c < 11; c++)
      if ((r * 7 + c * 13 + r * c) % 3 === 0)
        cells += `<rect x="${175 + c * 14}" y="${250 + r * 14}" width="12" height="12" fill="#252943"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="700" viewBox="0 0 500 700">
  <rect width="500" height="700" fill="#252943"/>
  <rect x="0" y="0" width="500" height="120" fill="#3A4EFB"/>
  <text x="250" y="72" font-family="${FONT}" font-size="26" font-weight="800" fill="#FFFFFF" text-anchor="middle">AKSARA CHAMPION · VIP</text>
  <rect x="160" y="235" width="180" height="180" rx="16" fill="#FFFFFF"/>
  ${cells}
  <text x="250" y="470" font-family="${FONT}" font-size="18" font-weight="700" fill="#FFFFFF" text-anchor="middle">Pendaftaran VIP aktif</text>
  <text x="250" y="500" font-family="${FONT}" font-size="15" fill="#DEE0ED" text-anchor="middle">Aksara Champion Desember 2026</text>
  <text x="250" y="590" font-family="${FONT}" font-size="14" fill="#DEE0ED" text-anchor="middle">Verifikasi: aksarachampions.com/verifikasi</text>
  <rect x="0" y="660" width="500" height="40" fill="#E3FF3B"/>
  <text x="250" y="686" font-family="${FONT}" font-size="14" font-weight="800" fill="#252943" text-anchor="middle">KARTU DEMO · BUKAN DOKUMEN RESMI</text>
</svg>`;
}

export async function GET(request: Request) {
  // Rute demo: hanya development.
  if (process.env.NODE_ENV === "production") return new Response("Not Found", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response("Silakan masuk terlebih dahulu.", { status: 401 });

  const side = new URL(request.url).searchParams.get("sisi");
  const svg = side === "belakang" ? back() : front(user.name);
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "private, max-age=300",
    },
  });
}

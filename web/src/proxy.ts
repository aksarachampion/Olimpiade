import { NextResponse, type NextRequest } from "next/server";

// Cek ringan (optimistic): hanya melihat ada/tidaknya cookie sesi.
// Validasi sebenarnya tetap dilakukan di server lewat requireUser().
const SESSION_COOKIE = "ac_session";

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;

  // Tautan leaderboard yang dibagikan ke orang luar: arahkan ke pengumuman pemenang publik.
  if (!hasSession && pathname === "/leaderboard") {
    return NextResponse.redirect(new URL("/pemenang", request.url));
  }
  if (!hasSession && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/beranda/:path*",
    "/event/:path*",
    "/kompetisi/:path*",
    "/pembayaran/:path*",
    "/twibbon/:path*",
    "/sobat-aksara/:path*",
    "/hasil/:path*",
    "/merchandise/:path*",
    "/loyalti/:path*",
    "/ujian/:path*",
    "/demo/:path*",
    "/admin/:path*",
    "/leaderboard/:path*",
    "/sertifikat/:path*",
    "/pengumuman/:path*",
    "/notifikasi/:path*",
    "/profil/:path*",
    "/pengaturan/:path*",
  ],
};

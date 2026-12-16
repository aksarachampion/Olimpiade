import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Gambar pratinjau tautan (Open Graph) default untuk semua halaman.
export const alt = "Aksara Champion — Olimpiade Nasional Online";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/lightmode-logo.png"), "base64");
  const levels = ["SD/MI", "SMP/MTs", "SMA/MA", "Perguruan Tinggi"];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "0 80px",
          color: "white",
          backgroundImage: "linear-gradient(135deg, #2f3fd9 0%, #2433b8 55%, #0b1240 100%)",
        }}
      >
        <div
          style={{
            width: 300,
            height: 300,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 64,
            background: "white",
            boxShadow: "0 30px 60px rgba(6, 11, 42, 0.35)",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) hanya mendukung <img>. */}
          <img src={`data:image/png;base64,${logo}`} width={250} height={250} alt="" />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              padding: "8px 20px",
              borderRadius: 999,
              background: "#e3ff3b",
              color: "#252943",
              fontSize: 26,
              fontWeight: 700,
            }}
          >
            Olimpiade Nasional Online
          </div>
          <div style={{ display: "flex", fontSize: 84, fontWeight: 800, letterSpacing: -2, lineHeight: 1 }}>
            Aksara Champion
          </div>
          <div style={{ display: "flex", fontSize: 32, color: "rgba(255,255,255,0.82)", lineHeight: 1.3, maxWidth: 680 }}>
            Ujian online, jalur Gratis &amp; VIP, dan sertifikat terverifikasi.
          </div>
          <div style={{ display: "flex", gap: 12, marginTop: 6 }}>
            {levels.map((l) => (
              <div
                key={l}
                style={{
                  display: "flex",
                  padding: "8px 18px",
                  borderRadius: 999,
                  border: "2px solid rgba(255,255,255,0.35)",
                  fontSize: 24,
                  fontWeight: 600,
                }}
              >
                {l}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}

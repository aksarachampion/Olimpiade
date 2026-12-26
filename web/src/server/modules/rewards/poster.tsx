import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { get } from "@/server/lib/blob";
import { rewardLevelLabel, type RewardKind } from "@/lib/reward";

/** Poster pengumuman pemenang (1080×1350, potret media sosial), dirender dari data pemenang. */
export type PosterData = {
  kind: RewardKind;
  winnerName: string;
  school: string;
  prizeName: string;
  prizeImageKey: string | null;
  levelCode: string;
  levelName: string;
  subjects: string[];
  achievement: string;
  eventName: string;
};

export const POSTER_SIZE = { width: 1080, height: 1350 };

const publicFile = (path: string) => readFile(join(process.cwd(), "public", path));
let assets: Promise<{ logo: string; fonts: { name: string; data: Buffer; weight: 500 | 700 | 800; style: "normal" }[] }> | null = null;

function loadAssets() {
  assets ??= (async () => {
    const [logo, ...fonts] = await Promise.all([
      publicFile("lightmode-logo.png"),
      publicFile("fonts/PlusJakartaSans-500.ttf"),
      publicFile("fonts/PlusJakartaSans-700.ttf"),
      publicFile("fonts/PlusJakartaSans-800.ttf"),
    ]);
    const weights = [500, 700, 800] as const;
    return { logo: `data:image/png;base64,${logo.toString("base64")}`, fonts: fonts.map((data, i) => ({ name: "Jakarta", data, weight: weights[i]!, style: "normal" as const })) };
  })().catch((error) => {
    assets = null;
    throw error;
  });
  return assets;
}

/** Gambar hadiah dikecilkan ke PNG (perender poster tidak mendukung WebP). Gagal = poster tanpa gambar. */
async function prizeImage(key: string | null) {
  if (!key) return null;
  try {
    const blob = await get(key, { access: "private" });
    if (!blob || blob.statusCode !== 200) return null;
    const bytes = Buffer.from(await new Response(blob.stream).arrayBuffer());
    const { default: sharp } = await import("sharp");
    const png = await sharp(bytes).rotate().resize(840, 400, { fit: "inside", withoutEnlargement: false }).png().toBuffer({ resolveWithObject: true });
    return { src: `data:image/png;base64,${png.data.toString("base64")}`, width: png.info.width, height: png.info.height };
  } catch (error) {
    console.error("[poster] gambar hadiah tidak bisa dimuat", error);
    return null;
  }
}

/** Ukuran huruf mengecil untuk teks panjang agar tetap muat. */
const fit = (text: string, steps: [number, number][], smallest: number) => steps.find(([max]) => text.length <= max)?.[1] ?? smallest;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

async function render(data: PosterData): Promise<Buffer> {
  const [{ logo, fonts }, image] = await Promise.all([loadAssets(), prizeImage(data.prizeImageKey)]);
  const level = rewardLevelLabel(data.levelCode, data.levelName);
  const name = clip(data.winnerName, 80);
  const chips = data.kind === "BIG" ? [`Jenjang ${level}`, clip(data.subjects[0] ?? "", 40)] : [`Jenjang ${level}`, `${data.subjects.length} mapel juara 1`];

  const response = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", padding: "56px 64px", color: "white", fontFamily: "Jakarta", fontWeight: 500, backgroundImage: "linear-gradient(160deg, #3a4efb 0%, #2f3fd9 38%, #0b1240 100%)" }}>
        <div style={{ position: "absolute", top: -220, right: -200, width: 620, height: 620, borderRadius: 620, background: "rgba(51,164,250,0.28)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -260, left: -220, width: 640, height: 640, borderRadius: 640, background: "rgba(58,78,251,0.35)", display: "flex" }} />

        <div style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <div style={{ display: "flex", width: 92, height: 92, borderRadius: 26, background: "white", alignItems: "center", justifyContent: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) hanya mendukung <img>. */}
              <img src={logo} width={76} height={76} alt="" />
            </div>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800 }}>Aksara Champion</div>
          </div>
          <div style={{ display: "flex", padding: "12px 26px", borderRadius: 999, background: "#e3ff3b", color: "#252943", fontSize: 26, fontWeight: 800 }}>
            {data.kind === "BIG" ? "BIG REWARD" : "MAIN REWARD"}
          </div>
        </div>

        <div style={{ display: "flex", marginTop: 40, fontSize: 30, color: "rgba(255,255,255,0.85)" }}>Selamat kepada pemenang</div>
        <div style={{ display: "flex", width: "100%", justifyContent: "center", textAlign: "center", marginTop: 10, fontSize: fit(name, [[16, 88], [26, 72], [44, 56]], 44), fontWeight: 800, lineHeight: 1.12, letterSpacing: -1.5 }}>{name}</div>
        <div style={{ display: "flex", justifyContent: "center", textAlign: "center", marginTop: 12, fontSize: 30, color: "rgba(255,255,255,0.85)" }}>{clip(data.school, 70)}</div>

        <div style={{ display: "flex", flex: 1, width: "100%", marginTop: 32, flexDirection: "column", alignItems: "center", justifyContent: "center", borderRadius: 44, background: "white", color: "#252943", padding: "32px 36px" }}>
          {image && (
            // eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) hanya mendukung <img>.
            <img src={image.src} width={image.width} height={image.height} alt="" style={{ borderRadius: 20 }} />
          )}
          <div style={{ display: "flex", marginTop: image ? 22 : 0, fontSize: 26, color: "#5b6075" }}>Memenangkan hadiah</div>
          <div style={{ display: "flex", textAlign: "center", justifyContent: "center", marginTop: 4, fontSize: fit(data.prizeName, [[20, 60], [36, 48]], 36), fontWeight: 800, lineHeight: 1.15, color: "#2f3fd9" }}>{clip(data.prizeName, 90)}</div>
        </div>

        <div style={{ display: "flex", gap: 16, marginTop: 30 }}>
          {chips.filter(Boolean).map((chip) => (
            <div key={chip} style={{ display: "flex", padding: "12px 26px", borderRadius: 999, border: "2px solid rgba(255,255,255,0.45)", fontSize: 28, fontWeight: 700 }}>{chip}</div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "center", textAlign: "center", marginTop: 22, fontSize: fit(data.achievement, [[60, 32], [120, 27]], 23), lineHeight: 1.35, fontWeight: 700 }}>{clip(data.achievement, 220)}</div>
        <div style={{ display: "flex", justifyContent: "center", textAlign: "center", marginTop: 18, fontSize: 26, color: "rgba(255,255,255,0.8)" }}>{clip(data.eventName, 80)}</div>
      </div>
    ),
    { ...POSTER_SIZE, fonts },
  );
  return Buffer.from(await response.arrayBuffer());
}

// Merender PNG cukup berat; simpan beberapa hasil terakhir di memori. Kuncinya isi poster itu sendiri,
// jadi perubahan data selalu menghasilkan gambar baru. Status tayang diperiksa pemanggil sebelum ke sini.
const CACHE_MAX = 40;
const cache = new Map<string, Promise<Buffer>>();

export function posterPng(data: PosterData): Promise<Buffer> {
  const key = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  const hit = cache.get(key);
  if (hit) return hit;
  const job = render(data);
  cache.set(key, job);
  job.catch(() => cache.delete(key));
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return job;
}

/** `no-store`: begitu dikembalikan ke Draft, poster tidak boleh tersisa di cache browser/proxy. */
export async function posterResponse(data: PosterData) {
  return new Response(new Uint8Array(await posterPng(data)), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
}

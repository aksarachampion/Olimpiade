/**
 * Bingkai twibbon Aksara Champion (1080×1080), digambar di <canvas>.
 * Jendela foto (WINDOW) dibuat transparan, sehingga bingkai bisa:
 *  - ditumpuk di atas foto peserta (pembuat twibbon di /twibbon), atau
 *  - diunduh sebagai PNG transparan untuk diunggah ke layanan twibbon lain.
 */
export const SIZE = 1080;
export const WINDOW = { x: 70, y: 196, w: 940, h: 650, r: 44 };

const C = {
  blueDeep: "#2f3fd9",
  blue: "#3a4efb",
  sky: "#33a4fa",
  lime: "#e3ff3b",
  navy: "#252943",
  white: "#ffffff",
};

export const TWIBBON_TEXT = {
  brand: "AKSARA CHAMPION",
  sub: "OLIMPIADE ONLINE NASIONAL 2026",
  date: "27–29 DES 2026",
  headline: "SAYA SIAP JADI JUARA!",
  info: "SD · SMP · SMA · PT  ·  aksarachampions.com",
  hashtag: "#AksaraChampion",
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Bintang 4 sudut (kilau) sebagai ornamen. */
function sparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.fillStyle = color;
  ctx.fill();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, weight: number, size: number, font: string) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(text).width <= maxW) break;
    s -= 2;
  } while (s > 12);
  return s;
}

/**
 * Gambar bingkai di ctx (ukuran SIZE×SIZE). `font` = font-family halaman
 * (Plus Jakarta Sans) agar tulisan sama dengan tampilan web.
 */
export function drawFrame(ctx: CanvasRenderingContext2D, font: string) {
  ctx.save();
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Latar gradien merek.
  const g = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  g.addColorStop(0, C.blueDeep);
  g.addColorStop(0.55, C.blue);
  g.addColorStop(1, C.sky);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Ornamen: lingkaran samar & titik-titik.
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = C.white;
  ctx.beginPath();
  ctx.arc(980, 120, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(60, 1000, 170, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.28;
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.arc(1000 - i * 22, 870 + j * 22, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Header: ikon AC + nama event.
  roundRect(ctx, 70, 52, 104, 104, 28);
  ctx.fillStyle = C.navy;
  ctx.fill();
  ctx.fillStyle = C.lime;
  ctx.font = `800 46px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("AC", 122, 106);

  // Lebar pil tanggal dihitung dulu agar judul tidak menabraknya.
  ctx.font = `800 26px ${font}`;
  const pillW = ctx.measureText(TWIBBON_TEXT.date).width + 48;
  const brandMax = SIZE - 70 - pillW - 24 - 196;

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.white;
  fitText(ctx, TWIBBON_TEXT.brand, brandMax, 800, 58, font);
  ctx.fillText(TWIBBON_TEXT.brand, 196, 108);
  ctx.fillStyle = C.lime;
  fitText(ctx, TWIBBON_TEXT.sub, brandMax, 700, 24, font);
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "3px";
  ctx.fillText(TWIBBON_TEXT.sub, 198, 148);
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";

  // Pil tanggal di kanan atas.
  ctx.font = `800 26px ${font}`;
  const dw = pillW;
  roundRect(ctx, SIZE - 70 - dw, 76, dw, 56, 28);
  ctx.fillStyle = C.lime;
  ctx.fill();
  ctx.fillStyle = C.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(TWIBBON_TEXT.date, SIZE - 70 - dw / 2, 105);

  // Panel bawah.
  roundRect(ctx, 70, 874, 940, 160, 36);
  ctx.fillStyle = C.navy;
  ctx.fill();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.lime;
  fitText(ctx, TWIBBON_TEXT.headline, 860, 800, 62, font);
  ctx.fillText(TWIBBON_TEXT.headline, 110, 950);
  // Hashtag di kanan, info di kiri — info diperkecil bila ruangnya kurang.
  ctx.textAlign = "right";
  ctx.font = `800 25px ${font}`;
  ctx.fillStyle = C.lime;
  ctx.fillText(TWIBBON_TEXT.hashtag, 970, 998);
  const tagW = ctx.measureText(TWIBBON_TEXT.hashtag).width;
  ctx.textAlign = "left";
  ctx.fillStyle = C.white;
  ctx.globalAlpha = 0.85;
  fitText(ctx, TWIBBON_TEXT.info, 970 - tagW - 32 - 112, 600, 25, font);
  ctx.fillText(TWIBBON_TEXT.info, 112, 998);
  ctx.globalAlpha = 1;

  // Kilau di sekitar jendela.
  sparkle(ctx, 1030, 260, 26, C.lime);
  sparkle(ctx, 1012, 318, 12, C.white);
  sparkle(ctx, 46, 790, 22, C.lime);
  sparkle(ctx, 40, 230, 12, C.white);

  // Bingkai putih + lubang foto transparan.
  const { x, y, w, h, r } = WINDOW;
  roundRect(ctx, x - 10, y - 10, w + 20, h + 20, r + 10);
  ctx.fillStyle = C.white;
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";

  // Label "PESERTA" menempel di sudut jendela.
  ctx.font = `800 24px ${font}`;
  const lw = ctx.measureText("PESERTA 2026").width + 40;
  roundRect(ctx, x + 28, y - 26, lw, 52, 26);
  ctx.fillStyle = C.lime;
  ctx.fill();
  ctx.strokeStyle = C.navy;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = C.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PESERTA 2026", x + 28 + lw / 2, y + 1);

  ctx.restore();
}

/** Pil nama peserta di tepi bawah jendela foto (opsional). */
export function drawName(ctx: CanvasRenderingContext2D, name: string, font: string) {
  const text = name.trim().slice(0, 40);
  if (!text) return;
  ctx.save();
  const size = fitText(ctx, text, 700, 800, 38, font);
  ctx.font = `800 ${size}px ${font}`;
  const w = ctx.measureText(text).width + 64;
  const x = SIZE / 2 - w / 2;
  const y = WINDOW.y + WINDOW.h - 34;
  roundRect(ctx, x, y, w, 68, 34);
  ctx.fillStyle = C.white;
  ctx.fill();
  ctx.strokeStyle = C.blue;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = C.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, SIZE / 2, y + 36);
  ctx.restore();
}

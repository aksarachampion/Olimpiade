"use client";

import { useRef, useState } from "react";
import { Card } from "@/components/ui/primitives";

type Victory = {
  name: string;
  school: string;
  subject: string;
  medalLabel: string;
  rank: number;
};

export function VictoryCard({ victory }: { victory: Victory }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [message, setMessage] = useState("");
  const caption = `Aku meraih ${victory.medalLabel} pada peringkat #${victory.rank} — ${victory.subject} (${victory.school}). #AksaraChampion`;

  const draw = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const gradient = ctx.createLinearGradient(0, 0, 1080, 1920);
    gradient.addColorStop(0, "#090913");
    gradient.addColorStop(0.55, "#21113d");
    gradient.addColorStop(1, "#8b1457");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = "#ef45ae";
    ctx.beginPath();
    ctx.arc(900, 260, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d8ff35";
    ctx.font = "700 74px sans-serif";
    ctx.fillText("AKSARA CHAMPION", 70, 150);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 160px sans-serif";
    ctx.fillText(`#${victory.rank}`, 70, 520);
    ctx.font = "700 58px sans-serif";
    ctx.fillText(victory.medalLabel.toUpperCase(), 70, 610);
    ctx.font = "700 76px sans-serif";
    wrapText(ctx, victory.name, 70, 950, 940, 96);
    ctx.fillStyle = "#f4eaf7";
    ctx.font = "500 44px sans-serif";
    wrapText(ctx, victory.school, 70, 1180, 940, 58);
    ctx.fillStyle = "#d8ff35";
    ctx.font = "700 48px sans-serif";
    wrapText(ctx, victory.subject, 70, 1370, 940, 64);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 38px sans-serif";
    ctx.fillText("PRESTASIMU BERBICARA", 70, 1780);
    return canvas;
  };

  const download = () => {
    const canvas = draw();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `aksara-champion-${victory.rank}-${victory.subject}.png`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage("Gambar PNG berhasil diunduh.");
    }, "image/png");
  };

  const share = async () => {
    const canvas = draw();
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const file = new File([blob], "aksara-victory.png", { type: "image/png" });
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      await navigator.share({ title: "Pencapaian Aksara Champion", text: caption, files: [file] });
      setMessage("Kartu pencapaian dibagikan.");
    } else {
      const url = `https://wa.me/?text=${encodeURIComponent(caption)}`;
      window.open(url, "_blank", "noopener,noreferrer");
      setMessage("WhatsApp terbuka. Unduh gambar untuk lampirkan sebagai Story.");
    }
  };

  const copyCaption = async () => {
    await navigator.clipboard.writeText(caption);
    setMessage("Caption disalin.");
  };

  return (
    <Card className="flex flex-col gap-3">
      <canvas ref={canvasRef} width={270} height={480} aria-label="Pratinjau kartu pencapaian" className="mx-auto hidden" />
      <div className="mx-auto flex aspect-[9/16] w-full max-w-[260px] flex-col justify-between rounded-3xl bg-[linear-gradient(150deg,#090913,#21113d_65%,#8b1457)] p-5 text-white">
        <span className="text-xs font-bold text-brand-lime">AKSARA CHAMPION</span>
        <div className="flex flex-col">
          <span className="text-5xl font-black text-white">#{victory.rank}</span>
          <span className="text-lg font-bold text-pink-300">{victory.medalLabel}</span>
        </div>
        <div className="flex flex-col gap-2">
          <b className="text-xl">{victory.name}</b>
          <span className="text-sm text-brand-mist">{victory.school}</span>
          <span className="font-bold text-brand-lime">{victory.subject}</span>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={download} className="min-h-11 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white">Unduh PNG</button>
        <button type="button" onClick={() => void share()} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">Bagikan</button>
        <button type="button" onClick={() => void copyCaption()} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">Salin caption</button>
        <button type="button" onClick={download} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">Instagram Story</button>
      </div>
      <p className="text-xs text-ink-muted">Untuk Instagram Story: unduh gambar, lalu unggah melalui Instagram Story.</p>
      {message && <p role="status" className="text-xs font-semibold text-success">{message}</p>}
    </Card>
  );
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = text.split(/\s+/);
  let line = "";
  let lineY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, lineY);
      line = word;
      lineY += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, lineY);
}

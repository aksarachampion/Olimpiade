"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Button, Card, cx } from "@/components/ui/primitives";
import { SIZE, TWIBBON_TEXT, drawName } from "@/lib/twibbon";
import { saveDraftFiles } from "@/lib/wizard-draft";

/** Jalur kembali ke wizard pendaftaran (sudah divalidasi di server: hanya /event/daftar…). */
export type TwibbonReturn = { href: string; competitionId?: string; requirementId?: string };

const CAPTION = `Aku ikut ${TWIBBON_TEXT.brand.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase())} 2026! 🏆
Olimpiade online nasional untuk SD, SMP, SMA, dan Perguruan Tinggi — ${TWIBBON_TEXT.date.toLowerCase()}.
Yuk daftar juga di aksarachampions.com

${TWIBBON_TEXT.hashtag} #OlimpiadeOnline #SiapJadiJuara`;

/**
 * Pembuat twibbon: unggah foto → geser & zoom → (opsional) nama → unduh PNG 1080×1080.
 * Semua diproses di browser; foto tidak dikirim ke server.
 */
export function TwibbonMaker({ defaultName, returnTo, frameUrl }: { defaultName: string; returnTo?: TwibbonReturn; frameUrl?: string }) {
  // PNG event dari admin menutupi seluruh kanvas; foto mengisi area di bawah bingkai.
  const photoWindow = useMemo(() => ({ x: 0, y: 0, w: SIZE, h: SIZE, r: 0 }), []);
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const fontRef = useRef("sans-serif");
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [ready, setReady] = useState(false);
  const [frameError, setFrameError] = useState("");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [name, setName] = useState("");
  const [showName, setShowName] = useState(true);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [usingAsProof, setUsingAsProof] = useState(false);
  const [proofError, setProofError] = useState("");
  const canUseAsProof = Boolean(returnTo?.competitionId && returnTo.requirementId);

  // Siapkan bingkai setelah font web termuat.
  useEffect(() => {
    let alive = true;
    (async () => {
      await document.fonts.ready;
      if (!alive) return;
      fontRef.current = getComputedStyle(document.body).fontFamily || "sans-serif";
      const f = document.createElement("canvas");
      f.width = f.height = SIZE;
      if (!frameUrl) {
        setFrameError("Bingkai Twibbon untuk event ini belum tersedia. Silakan coba lagi setelah panitia mengunggah bingkai.");
        return;
      }
      const frame = await new Promise<HTMLImageElement | null>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = frameUrl;
      });
      if (!alive) return;
      if (!frame) {
        setFrameError("Bingkai Twibbon gagal dimuat. Muat ulang halaman atau coba lagi nanti.");
        return;
      }
      f.getContext("2d")!.drawImage(frame, 0, 0, SIZE, SIZE);
      frameRef.current = f;
      setFrameError("");
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [frameUrl]);

  const render = useCallback(
    (ctx: CanvasRenderingContext2D, forExport: boolean) => {
      ctx.clearRect(0, 0, SIZE, SIZE);
      const { x, y, w, h, r } = photoWindow;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.clip();
      if (img) {
        const base = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
        const dw = img.naturalWidth * base;
        const dh = img.naturalHeight * base;
        ctx.drawImage(img, x + w / 2 + off.x - dw / 2, y + h / 2 + off.y - dh / 2, dw, dh);
      } else if (!forExport) {
        ctx.fillStyle = "#eef0ff";
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = "#5b6075";
        ctx.font = `700 40px ${fontRef.current}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Unggah fotomu di sini", x + w / 2, y + h / 2 - 20);
        ctx.font = `500 28px ${fontRef.current}`;
        ctx.fillText("Foto setengah badan / wajah terlihat jelas", x + w / 2, y + h / 2 + 30);
      }
      ctx.restore();
      if (frameRef.current) ctx.drawImage(frameRef.current, 0, 0);
      if (showName && name.trim()) drawName(ctx, name, fontRef.current);
    },
    [img, zoom, off, name, showName, photoWindow],
  );

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx && ready) render(ctx, false);
  }, [render, ready]);

  function onFile(file: File | undefined) {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      setImg(im);
      setZoom(1);
      setOff({ x: 0, y: 0 });
      setDownloaded(false);
    };
    im.src = url;
  }

  // Geser foto dengan mouse / jari (koordinat layar → koordinat kanvas 1080).
  function toCanvas(e: React.PointerEvent) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) * SIZE) / rect.width, y: ((e.clientY - rect.top) * SIZE) / rect.height };
  }

  function save(blobName: string, canvas: HTMLCanvasElement) {
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = blobName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  }

  /** Simpan twibbon jadi sebagai bukti syarat di draf pendaftaran (IndexedDB), lalu kembali ke wizard. */
  async function applyAsProof() {
    if (!returnTo?.competitionId || !returnTo.requirementId || usingAsProof) return;
    setUsingAsProof(true);
    setProofError("");
    try {
      const c = document.createElement("canvas");
      c.width = c.height = SIZE;
      render(c.getContext("2d")!, true);
      const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("render");
      const file = new File([blob], "twibbon-aksara-champion.jpg", { type: "image/jpeg", lastModified: Date.now() });
      await saveDraftFiles(returnTo.competitionId, returnTo.requirementId, [file]);
      router.push(returnTo.href);
    } catch {
      setProofError("Gambar gagal disimpan sebagai bukti. Unduh twibbon lalu unggah manual di halaman pendaftaran.");
      setUsingAsProof(false);
    }
  }

  function downloadTwibbon() {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    render(c.getContext("2d")!, true);
    save("twibbon-aksara-champion.png", c);
    setDownloaded(true);
  }

  return (
    <>
    {returnTo && (
      <div className="sticky top-2 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-blue/30 bg-brand-blue-tint p-3 shadow-sm sm:p-4">
        <span className="text-[13px] font-semibold text-brand-blue-deep">Isian pendaftaranmu tersimpan. Selesai membuat twibbon? Kembali dan lanjutkan.</span>
        <Link
          href={returnTo.href}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-brand-blue bg-surface px-4 text-[13px] font-bold text-brand-blue-deep hover:bg-brand-blue-soft"
        >
          <Icon name="arrowRight" size={16} className="rotate-180" /> Kembali ke pendaftaran
        </Link>
      </div>
    )}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Card className="flex flex-col gap-3 p-3 sm:p-4">
        {frameError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{frameError}</p>}
        <canvas
          ref={canvasRef}
          width={SIZE}
          height={SIZE}
          aria-label="Pratinjau twibbon"
          role="img"
          className={cx(
            "aspect-square w-full touch-none rounded-[20px] bg-canvas",
            img ? "cursor-grab active:cursor-grabbing" : "",
          )}
          onPointerDown={(e) => {
            if (!img) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = toCanvas(e);
            drag.current = { x: p.x, y: p.y, ox: off.x, oy: off.y };
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const p = toCanvas(e);
            setOff({ x: drag.current.ox + p.x - drag.current.x, y: drag.current.oy + p.y - drag.current.y });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        />
        <p className="px-1 text-xs text-ink-muted">
          {img ? "Geser foto untuk mengatur posisi. Gunakan zoom untuk memperbesar." : "Fotomu hanya diproses di perangkat ini, tidak diunggah ke server."}
        </p>
      </Card>

      <div className="flex flex-col gap-5">
        <Card className="flex flex-col gap-4">
          <h2 className="text-[17px] font-bold">1. Pasang fotomu</h2>
          <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-blue px-5 text-[15px] font-bold text-white transition focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand-blue hover:bg-brand-blue-deep dark:hover:text-brand-navy">
            <Icon name="image" size={18} />
            {img ? "Ganti foto" : "Pilih foto"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>

          <div className={cx("flex flex-col gap-2", !img && "pointer-events-none opacity-50")}>
            <label htmlFor="tw-zoom" className="flex justify-between text-[13px] font-semibold">
              <span>Zoom</span>
              <span className="tabular text-ink-muted">{Math.round(zoom * 100)}%</span>
            </label>
            <input
              id="tw-zoom"
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="accent-brand-blue"
            />
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOff({ x: 0, y: 0 });
              }}
              className="self-start text-xs font-semibold text-brand-blue-deep underline underline-offset-2"
            >
              Atur ulang posisi
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="tw-name" className="text-[13px] font-semibold">Nama di twibbon (opsional)</label>
            <div className="flex gap-2">
              <input
                id="tw-name"
                value={name}
                maxLength={40}
                placeholder={defaultName}
                onChange={(e) => setName(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3.5 text-sm outline-none focus:border-brand-blue"
              />
              {!name && <Button variant="outline" className="min-h-11 px-3.5 text-[13px]" onClick={() => setName(defaultName)}>Pakai namaku</Button>}
            </div>
            {name && <label className="flex items-center gap-2 text-[13px] text-ink-muted"><input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} className="accent-brand-blue" /> Tampilkan nama</label>}
          </div>

        </Card>

        {returnTo && canUseAsProof && (
          <Card className="flex flex-col gap-3 border-brand-blue/40">
            <h2 className="text-[17px] font-bold">Pakai sebagai bukti syarat</h2>
            <Button variant="blue" className="min-h-12 text-[15px]" disabled={!img || !ready || usingAsProof} onClick={() => void applyAsProof()}>
              <Icon name="check" size={18} /> {usingAsProof ? "Menyimpan…" : "Pakai gambar ini sebagai bukti & kembali"}
            </Button>
            <p className="text-xs leading-relaxed text-ink-muted">
              {img ? "Gambar twibbon dipasang di syarat \u201cUpload Twibbon\u201d. " : "Pasang fotomu dulu. "}
              Jangan lupa tetap posting di Instagram; panitia bisa meminta tangkapan layar postinganmu.
            </p>
            {proofError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{proofError}</p>}
          </Card>
        )}

        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-bold">{returnTo && canUseAsProof ? "Unduh & posting" : "2. Unduh & posting"}</h2>
          <Button variant="blue" className="min-h-12 text-[15px]" disabled={!img || !ready} onClick={downloadTwibbon}>
            <Icon name="download" size={18} /> Unduh twibbon (PNG)
          </Button>
          {downloaded && (
            <p role="status" className="flex items-center gap-2 text-[13px] font-semibold text-success">
              <Icon name="check" size={16} strokeWidth={2.5} /> Twibbon tersimpan. Posting di Instagram dengan caption di bawah.
            </p>
          )}
          <div className="flex flex-col gap-2 rounded-2xl bg-canvas p-3.5">
            <span className="text-xs font-semibold text-ink-muted">Caption Instagram</span>
            <p className="text-[13px] leading-relaxed whitespace-pre-line">{CAPTION}</p>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(CAPTION);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {}
              }}
              className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-xl border border-line bg-surface px-3.5 text-[13px] font-bold"
            >
              <Icon name={copied ? "check" : "clipboard"} size={15} /> {copied ? "Tersalin" : "Salin caption"}
            </button>
          </div>
          <button
            type="button"
            disabled={!ready}
            onClick={() => frameRef.current && save("bingkai-twibbon-aksara-champion.png", frameRef.current)}
            className="self-start text-xs font-semibold text-ink-muted underline underline-offset-2 hover:text-ink"
          >
            Unduh bingkainya saja (PNG transparan)
          </button>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-bold">{returnTo && canUseAsProof ? "Kembali ke pendaftaran" : "3. Kembali ke pendaftaran"}</h2>
          <p className="text-[13px] leading-relaxed text-ink-muted">
            Setelah twibbon diposting, ambil tangkapan layar postingannya lalu unggah di syarat &ldquo;Upload twibbon&rdquo;.
          </p>
          <Link
            href={returnTo?.href ?? "/event/daftar?jenis=gratis"}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-brand-blue px-4 text-[13px] font-bold text-brand-blue-deep hover:bg-brand-blue-soft"
          >
            Lanjut isi syarat Gratis <Icon name="arrowRight" size={16} />
          </Link>
        </Card>
      </div>
    </div>
    </>
  );
}

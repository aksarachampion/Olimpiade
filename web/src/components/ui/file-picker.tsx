"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";

/** Tipe gambar bawaan yang diterima FilePicker (sama dengan bukti pembayaran). */
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

const COMPRESS_THRESHOLD_BYTES = 1.5 * 1024 * 1024;
const COMPRESSIBLE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Format ukuran berkas ramah pembaca, mis. "1,4 MB" atau "320 KB". */
export function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("id-ID")} KB`;
}

/**
 * Perkecil gambar besar di browser sebelum diunggah agar tidak kena batas ukuran server.
 * Hanya berlaku untuk JPEG/PNG/WebP di atas `thresholdBytes` (bawaan 1,5 MB): sisi terpanjang
 * diperkecil ke `maxSide` (bawaan 1800 px) lalu disimpan ulang sebagai JPEG kualitas ~0,85.
 * Bila gagal (browser tidak bisa membaca gambar) atau hasilnya tidak lebih kecil, berkas asli dikembalikan.
 */
export async function compressImage(
  file: File,
  { maxSide = 1800, quality = 0.85, thresholdBytes = COMPRESS_THRESHOLD_BYTES }: { maxSide?: number; quality?: number; thresholdBytes?: number } = {},
): Promise<File> {
  if (typeof document === "undefined" || !COMPRESSIBLE_TYPES.includes(file.type) || file.size <= thresholdBytes) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("decode"));
      img.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // Latar putih supaya area transparan PNG tidak menjadi hitam di JPEG.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size === 0 || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Pratinjau gambar; object URL dibuat & dicabut di effect tanpa setState (aman di StrictMode). */
function Thumbnail({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- pratinjau object URL lokal, bukan aset yang perlu dioptimasi.
  return <img ref={ref} alt="" className="size-full object-cover" />;
}

export type FilePickerStatus = "checking" | "valid" | "invalid";

export type FilePickerProps = {
  /** Label yang terlihat & terhubung ke input (wajib demi aksesibilitas). */
  label: string;
  /** Teks bantu di bawah label, mis. format dan batas ukuran. */
  hint?: string;
  /** Berkas yang sedang dipilih (dikendalikan induk). `undefined` = belum ada. */
  file?: File;
  /** Dipanggil dengan berkas terpilih (sudah dikompres bila `compress`), atau `undefined` saat dihapus. */
  onChange: (file: File | undefined) => void;
  accept?: string;
  disabled?: boolean;
  /** Perkecil otomatis gambar > 1,5 MB (maks. 1800 px, JPEG ~0,85) sebelum diteruskan ke `onChange`. */
  compress?: boolean;
  /** Status validasi dari induk, ditampilkan di bawah berkas. */
  status?: FilePickerStatus;
  /** Pesan pendamping status (mis. alasan tidak valid). */
  message?: string;
  buttonLabel?: string;
  id?: string;
  className?: string;
};

/**
 * Pemilih berkas bergaya: input file asli disembunyikan (tetap bisa difokus keyboard), diganti
 * zona tarik-lepas + tombol "Pilih file". Setelah memilih, tampil pratinjau, nama, ukuran, dan aksi Ganti/Hapus.
 */
export function FilePicker({
  label,
  hint,
  file,
  onChange,
  accept = IMAGE_ACCEPT,
  disabled = false,
  compress = false,
  status,
  message,
  buttonLabel = "Pilih file bukti",
  id,
  className,
}: FilePickerProps) {
  const autoId = useId();
  const inputId = id ?? `file-${autoId}`;
  const hintId = `${inputId}-hint`;
  const statusId = `${inputId}-status`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [working, setWorking] = useState(false);
  const [compressedFrom, setCompressedFrom] = useState<{ file: File; originalSize: number } | null>(null);
  const pickToken = useRef(0);

  const accepted = accept.split(",").map((type) => type.trim()).filter(Boolean);
  const isAccepted = (picked: File) => accepted.length === 0 || accepted.includes(picked.type);

  const handle = async (picked: File | undefined) => {
    const token = ++pickToken.current;
    setCompressedFrom(null);
    if (!picked) { onChange(undefined); return; }
    if (!compress) { onChange(picked); return; }
    setWorking(true);
    try {
      const result = await compressImage(picked);
      if (token !== pickToken.current) return;
      if (result !== picked) setCompressedFrom({ file: result, originalSize: picked.size });
      onChange(result);
    } finally {
      if (token === pickToken.current) setWorking(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = Array.from(event.dataTransfer.files).find(isAccepted) ?? event.dataTransfer.files[0];
    if (dropped) void handle(dropped);
  };
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (!disabled) setDragging(true);
  };
  const dropHandlers = { onDrop, onDragOver, onDragEnter: onDragOver, onDragLeave: () => setDragging(false) };

  const describedBy = [hint ? hintId : "", status || working ? statusId : ""].filter(Boolean).join(" ") || undefined;
  const statusLine = working ? (
    <span className="inline-flex items-center gap-1.5 text-ink-muted"><Icon name="refresh" size={14} className="animate-spin motion-reduce:animate-none" />Menyiapkan gambar…</span>
  ) : status === "checking" ? (
    <span className="inline-flex items-center gap-1.5 text-ink-muted"><Icon name="refresh" size={14} className="animate-spin motion-reduce:animate-none" />Memeriksa gambar…</span>
  ) : status === "valid" ? (
    <span className="inline-flex items-center gap-1.5 font-semibold text-success"><Icon name="check" size={14} strokeWidth={2.5} />Siap dikirim{message ? <span className="font-normal text-ink-muted"> · {message}</span> : null}</span>
  ) : status === "invalid" ? (
    <span role="alert" className="inline-flex items-start gap-1.5 font-semibold text-danger"><Icon name="warning" size={14} className="mt-px flex-none" />{message ?? "File tidak valid."}</span>
  ) : null;

  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <div className="flex flex-col gap-0.5">
        <label htmlFor={inputId} className="text-sm font-semibold text-ink">{label}</label>
        {hint && <p id={hintId} className="text-xs text-ink-muted">{hint}</p>}
      </div>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        disabled={disabled}
        aria-describedby={describedBy}
        className="peer sr-only"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          // Kosongkan supaya memilih berkas yang sama lagi tetap memicu onChange.
          event.target.value = "";
          if (picked) void handle(picked);
        }}
      />
      {file ? (
        <div
          {...dropHandlers}
          className={cx(
            "flex items-center gap-3 rounded-2xl border bg-surface p-3 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-blue peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface",
            dragging ? "border-brand-blue bg-brand-blue-tint" : status === "invalid" ? "border-danger-line" : "border-line",
          )}
        >
          <div className="flex size-16 flex-none items-center justify-center overflow-hidden rounded-xl border border-line-soft bg-canvas text-ink-muted">
            {file.type.startsWith("image/") ? <Thumbnail file={file} /> : <Icon name={file.type === "application/pdf" ? "book" : "image"} size={22} />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="truncate text-sm font-semibold text-ink" title={file.name}>{file.name}</p>
            <p className="text-xs text-ink-muted">
              {formatFileSize(file.size)}
              {compressedFrom?.file === file ? ` · diperkecil dari ${formatFileSize(compressedFrom.originalSize)}` : ""}
            </p>
            {statusLine && <p id={statusId} aria-live="polite" className="text-xs">{statusLine}</p>}
          </div>
          <div className="flex flex-none flex-col gap-1.5 sm:flex-row">
            <button
              type="button"
              disabled={disabled || working}
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="refresh" size={14} />Ganti
            </button>
            <button
              type="button"
              disabled={disabled || working}
              onClick={() => void handle(undefined)}
              aria-label={`Hapus ${file.name}`}
              className="inline-flex min-h-9 items-center justify-center rounded-xl px-2.5 text-ink-muted transition hover:bg-canvas hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          {...dropHandlers}
          aria-hidden="true"
          className={cx(
            "group flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors peer-focus-visible:border-brand-blue peer-focus-visible:ring-2 peer-focus-visible:ring-brand-blue/30",
            disabled ? "cursor-not-allowed border-line opacity-60" : "cursor-pointer",
            !disabled && (dragging ? "border-brand-blue bg-brand-blue-tint" : "border-line-strong bg-canvas/60 hover:border-brand-blue hover:bg-brand-blue-tint"),
          )}
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-brand-blue-soft text-brand-blue-deep transition-transform group-hover:scale-105 motion-reduce:transition-none">
            <Icon name={accept.includes("pdf") ? "book" : "image"} size={20} />
          </span>
          <span className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white shadow-sm transition group-hover:bg-brand-blue-deep">
            <Icon name="plus" size={16} strokeWidth={2.5} />{buttonLabel}
          </span>
          <span className="text-xs text-ink-muted">{dragging ? "Lepaskan untuk mengunggah" : `atau tarik & lepas ${accept.includes("pdf") ? "file" : "gambar"} ke sini`}</span>
        </label>
      )}
      {!file && statusLine && <p id={statusId} aria-live="polite" className="text-xs">{statusLine}</p>}
    </div>
  );
}

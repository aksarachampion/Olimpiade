/** Batas ukuran bukti pembayaran (harus sama dengan batas di API /api/payments/[id]/proof). */
export const MAX_PAYMENT_PROOF_BYTES = 4 * 1024 * 1024;
export const PAYMENT_PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Checks the declared image type and the file signature before enabling submit. */
export async function isValidPaymentProofFile(file: Pick<File, "type" | "size" | "arrayBuffer">) {
  if (file.size < 1 || file.size > MAX_PAYMENT_PROOF_BYTES) return false;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  if (file.type === "image/webp") return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

/**
 * Menyiapkan berkas bukti di browser. Foto kamera HP sering melebihi 4 MB, jadi gambar JPEG/PNG/WebP
 * yang terlalu besar diperkecil dan dikompres ke JPEG sampai di bawah batas. Format lain (mis. HEIC)
 * tidak bisa dibaca browser dan diminta diganti ke JPG.
 */
export async function prepareProofFile(file: File): Promise<{ file?: File; error?: string }> {
  if (!(PAYMENT_PROOF_TYPES as readonly string[]).includes(file.type)) {
    return { error: "Format tidak didukung. Gunakan gambar JPG, PNG, atau WebP (foto HEIC dari iPhone simpan dulu sebagai JPG)." };
  }
  if (await isValidPaymentProofFile(file)) return { file };
  if (file.size > MAX_PAYMENT_PROOF_BYTES) {
    const compressed = await shrinkImage(file);
    if (compressed) return { file: compressed };
    return { error: "Ukuran gambar melebihi 4 MB dan tidak dapat diperkecil. Gunakan tangkapan layar atau foto dengan ukuran lebih kecil." };
  }
  return { error: "Berkas bukan gambar JPG, PNG, atau WebP yang valid. Pilih ulang bukti pembayaranmu." };
}

async function shrinkImage(file: File): Promise<File | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("decode"));
      img.src = url;
    });
    const maxSide = 2000;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.8, 0.7, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_PAYMENT_PROOF_BYTES && blob.size > 0) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

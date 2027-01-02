import Image from "next/image";
import { cx } from "@/components/ui/primitives";

/**
 * Aksa, maskot resmi Aksara Champion. Aset ada di public/images/mascot/aksa: dipotong dari
 * lembar referensi resmi, ditambah gambar ekspresi dari pemilik produk.  */
const dir = "/images/mascot/aksa";
const main = { src: `${dir}/aksa-main.webp`, width: 848, height: 992 };
const ASSETS = {
  main,
  tanya: { src: `${dir}/aksa-tanya.webp`, width: 819, height: 900 },
  vip: { src: `${dir}/aksa-vip.webp`, width: 864, height: 900 },
  bingung: { src: `${dir}/aksa-bingung.webp`, width: 797, height: 900 },
  intip: { src: `${dir}/aksa-intip.webp`, width: 251, height: 318, whole: true },
  tawa: { src: `${dir}/aksa-tawa.webp`, width: 282, height: 353, whole: true },
  kaget: { src: `${dir}/aksa-kaget.webp`, width: 312, height: 296, whole: true },
  juara: { src: `${dir}/aksa-juara.webp`, width: 277, height: 325, whole: true },
  papan: { src: `${dir}/aksa-papan.webp`, width: 304, height: 299, whole: true },
  tunjuk: { src: `${dir}/aksa-tunjuk.webp`, width: 297, height: 320, whole: true },
  mikir: { src: `${dir}/aksa-mikir.webp`, width: 250, height: 301, whole: true },
  jalan: { src: `${dir}/aksa-jalan.webp`, width: 240, height: 341, whole: true },
  laptop: { src: `${dir}/aksa-laptop.webp`, width: 308, height: 327, whole: true },
  teliti: { src: `${dir}/aksa-teliti.webp`, width: 304, height: 272, whole: true },
  santai: { src: `${dir}/aksa-santai.webp`, width: 395, height: 296, whole: true },
  sorak: { src: `${dir}/aksa-sorak.webp`, width: 261, height: 325, whole: true },
  umumkan: { src: `${dir}/aksa-umumkan.webp`, width: 309, height: 331, whole: true },
  bintang: { src: `${dir}/aksa-bintang.webp`, width: 278, height: 319, whole: true },
  sapa: { src: `${dir}/aksa-sapa.webp`, width: 342, height: 354, whole: true },
  melambai: { src: `${dir}/aksa-melambai.webp`, width: 328, height: 263, whole: true },
  sedih: { src: `${dir}/aksa-sedih.webp`, width: 283, height: 255, whole: true },
  bangkit: { src: `${dir}/aksa-bangkit.webp`, width: 290, height: 264, whole: true },
  jam: { src: `${dir}/aksa-jam.webp`, width: 270, height: 267, whole: true },
  toa: { src: `${dir}/aksa-toa.webp`, width: 313, height: 266, whole: true },
  selebrasi: { src: `${dir}/aksa-selebrasi.webp`, width: 288, height: 270, whole: true },
  menunggu: { src: `${dir}/aksa-menunggu.webp`, width: 261, height: 265, whole: true },
  belajar: { src: `${dir}/aksa-belajar.webp`, width: 289, height: 277, whole: true },
  loading: { src: `${dir}/aksa-loading.webp`, width: 268, height: 252, whole: true },
  langkah: { src: `${dir}/aksa-langkah.webp`, width: 349, height: 229, whole: true },
  nilaiAplus: { src: `${dir}/aksa-nilai-aplus.webp`, width: 451, height: 500, whole: true },
  nilaiA: { src: `${dir}/aksa-nilai-a.webp`, width: 466, height: 595, whole: true },
  nilaiBplus: { src: `${dir}/aksa-nilai-bplus.webp`, width: 485, height: 506, whole: true },
};

export type MascotPose = keyof typeof ASSETS;

export function Mascot({
  pose = "main",
  alt = "",
  sizes = "200px",
  float = false,
  preload = false,
  className,
}: {
  pose?: MascotPose;
  /** Kosong = dekoratif (diabaikan pembaca layar). */
  alt?: string;
  sizes?: string;
  float?: boolean;
  /** Hanya untuk gambar besar di atas lipatan (hero). */
  preload?: boolean;
  className?: string;
}) {
  const asset = ASSETS[pose];
  return (
    <Image
      src={asset.src}
      width={asset.width}
      height={asset.height}
      alt={alt}
      sizes={sizes}
      preload={preload}
      fetchPriority={preload ? "high" : undefined}
      // Pose yang terpotong di bagian bawah dipudarkan; pose utuh tampil apa adanya.
      className={cx("h-auto select-none", !("whole" in asset) && "[mask-image:linear-gradient(to_bottom,black_88%,transparent)]", float && "aksa-float", className)}
    />
  );
}

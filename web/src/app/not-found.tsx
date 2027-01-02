import { Mascot } from "@/components/brand/mascot";
import { ButtonLink } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Mascot alt="Aksa" sizes="200px" className="w-[200px]" />
      <h1 className="text-2xl font-bold">Halaman tidak ditemukan</h1>
      <p className="max-w-sm text-sm text-ink-muted">Maaf, Champion. Halaman yang kamu cari tidak ada atau sudah dipindahkan.</p>
      <ButtonLink href="/" variant="blue">Kembali ke awal</ButtonLink>
    </main>
  );
}

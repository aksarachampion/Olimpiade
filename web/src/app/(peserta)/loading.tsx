import { Mascot } from "@/components/brand/mascot";

export default function PesertaLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat halaman" className="flex flex-col gap-6 animate-pulse">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="h-8 w-48 rounded-xl bg-surface" />
          <div className="h-4 w-72 max-w-full rounded-lg bg-surface/80" />
        </div>
        <div className="h-11 w-32 rounded-2xl bg-surface" />
      </div>
      <div className="flex h-44 items-center justify-center rounded-3xl bg-surface">
        <Mascot pose="loading" sizes="128px" className="h-32 w-auto" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-36 rounded-[28px] bg-surface" />
        ))}
      </div>
    </div>
  );
}

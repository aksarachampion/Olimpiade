export default function AdminLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat halaman admin" className="flex flex-col gap-6 animate-pulse">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="h-8 w-52 rounded-xl bg-surface" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-surface/80" />
        </div>
        <div className="h-11 w-36 rounded-full bg-surface" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 rounded-[24px] bg-surface" />
        ))}
      </div>
      <div className="h-80 rounded-[24px] bg-surface" />
    </div>
  );
}

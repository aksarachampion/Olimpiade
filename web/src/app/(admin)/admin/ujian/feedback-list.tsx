"use client";

import { useEffect, useState } from "react";
import { DataTable, fmtDate, type Column } from "@/components/admin/kit";
import { adminFetch } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";

type FeedbackRow = {
  id: string;
  rating: number | null;
  message: string | null;
  createdAt: string;
  eventId: string;
  event: string;
  subject: string;
  name: string;
  school: string;
  registrationType: "FREE" | "VIP";
};

/** Daftar masukan opsional peserta setelah mengumpulkan ujian. */
export function FeedbackList() {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    adminFetch<{ rows: FeedbackRow[] }>("/api/admin/exams/feedback")
      .then((res) => { if (alive) setRows(res.rows); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Gagal memuat feedback."); });
    return () => { alive = false; };
  }, []);

  const rated = (rows ?? []).filter((r) => r.rating);
  const average = rated.length ? rated.reduce((sum, r) => sum + (r.rating ?? 0), 0) / rated.length : 0;
  const events = [...new Map((rows ?? []).map((r) => [r.eventId, r.event])).entries()].map(([value, label]) => ({ value, label }));

  const columns: Column<FeedbackRow>[] = [
    { key: "createdAt", header: "Waktu", sortable: true, sortValue: (r) => Date.parse(r.createdAt), value: (r) => fmtDate(r.createdAt, true) },
    {
      key: "name",
      header: "Peserta",
      sortable: true,
      value: (r) => r.name,
      render: (r) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{r.name}</span>
          <span className="truncate text-xs text-ink-muted">{r.school} · {r.registrationType === "VIP" ? "VIP" : "Gratis"}</span>
        </span>
      ),
    },
    { key: "subject", header: "Mapel", sortable: true, value: (r) => r.subject, secondary: true },
    { key: "rating", header: "Rating", sortable: true, align: "right", value: (r) => r.rating ?? 0, render: (r) => (r.rating ? <span className="tabular font-semibold text-[#c98f00]">{"★".repeat(r.rating)}<span className="text-line">{"★".repeat(5 - r.rating)}</span></span> : <span className="text-ink-muted">—</span>) },
    { key: "message", header: "Masukan", value: (r) => r.message ?? "", render: (r) => <span className="text-sm whitespace-pre-line">{r.message || <span className="text-ink-muted">—</span>}</span> },
  ];

  if (error) return <Note>{error}</Note>;
  return (
    <div className="flex flex-col gap-3">
      {rows && rows.length > 0 && (
        <p className="text-sm text-ink-muted">
          {rows.length.toLocaleString("id-ID")} masukan
          {rated.length > 0 && <> · rata-rata rating <b className="text-ink">{average.toFixed(1)}</b> dari 5 ({rated.length} penilai)</>}
        </p>
      )}
      <DataTable
        rows={rows ?? []}
        columns={columns}
        getKey={(r) => r.id}
        searchText={(r) => `${r.name} ${r.school} ${r.subject} ${r.event} ${r.message ?? ""}`}
        searchPlaceholder="Cari peserta, mapel, atau isi masukan…"
        filters={[
          { key: "event", label: "Event", options: events, get: (r) => r.eventId },
          { key: "rating", label: "Rating", options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} bintang` })), get: (r) => String(r.rating ?? "") },
        ]}
        pageSize={15}
        emptyText={rows ? "Belum ada feedback dari peserta" : "Memuat feedback…"}
        exportName="feedback-ujian"
      />
    </div>
  );
}

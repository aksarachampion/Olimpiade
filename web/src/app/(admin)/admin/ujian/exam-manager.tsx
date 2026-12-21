"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge, Note } from "@/components/ui/primitives";
import {
  AdminButton,
  AdminStat,
  DataTable,
  RowAction,
  Segmented,
  StatusPill,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { fetchExamOverview } from "./exam-utils";
import type { ExamSession, ExamWindow, SeriesPoint } from "./exam-types";
import { LiveMonitor } from "./live-monitor";
import { ReminderButton } from "./reminder-button";
import { FeedbackList } from "./feedback-list";

type View = "jendela" | "monitor" | "feedback";

/** Data monitor dari server. `loaded` false sebelum pemuatan pertama berhasil. */
export type Sim = {
  loaded: boolean;
  clock: string;
  violationReviewThreshold: number;
  sessions: ExamSession[];
  windows: ExamWindow[];
  series: Record<string, SeriesPoint[]>;
};

const EMPTY: Sim = { loaded: false, clock: "--:--", violationReviewThreshold: 3, sessions: [], windows: [], series: {} };

const pkgLabel = { DRAFT: "Draf", REVIEW: "Ditinjau", APPROVED: "Disetujui", LOCKED: "Terkunci" } as const;

const REFRESH_MS = 15000;

export function ExamManager() {
  const toast = useToast();
  const [sim, setSim] = useState<Sim>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("monitor");
  const [auto, setAuto] = useState(true);
  const [selected, setSelected] = useState<string>("");

  // Pemuatan dari server: muat awal, lalu polling ±15 detik selama "Perbarui otomatis" aktif.
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchExamOverview().then(
        (data) => {
          if (!alive) return;
          setSim({ loaded: true, clock: data.clock, violationReviewThreshold: data.violationReviewThreshold, windows: data.windows, sessions: data.sessions, series: data.series });
          setError(null);
        },
        (err: unknown) => {
          if (alive) setError(err instanceof Error ? err.message : "Gagal memuat data ujian.");
        },
      );
    void load();
    const t = auto ? setInterval(() => void load(), REFRESH_MS) : null;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [auto]);

  // Pembaruan manual (tombol Perbarui dan setelah aksi perpanjangan).
  const refresh = useCallback(async () => {
    try {
      const data = await fetchExamOverview();
      setSim({ loaded: true, clock: data.clock, violationReviewThreshold: data.violationReviewThreshold, windows: data.windows, sessions: data.sessions, series: data.series });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data ujian.");
    }
  }, []);

  const { windows, sessions } = sim;
  const open = windows.filter((w) => w.windowStatus === "OPEN");
  const upcoming = windows.filter((w) => w.windowStatus === "SCHEDULED");
  const readyUpcoming = upcoming.filter((w) => w.packageStatus === "LOCKED").length;
  const liveSessions = sessions.filter((s) => open.some((w) => w.id === s.windowId));
  const active = liveSessions.filter((s) => s.status === "IN_PROGRESS").length;
  const issues = liveSessions.filter((s) => s.status === "IN_PROGRESS" && s.connection !== "ONLINE").length;

  const submittedOf = (w: ExamWindow) => {
    const list = sessions.filter((s) => s.windowId === w.id);
    return list.length ? list.filter((s) => s.status === "SUBMITTED").length : w.submitted;
  };

  const monitor = (w: ExamWindow) => {
    setSelected(w.id);
    setView("monitor");
  };

  const openWindowInfo = (w: ExamWindow) => {
    if (w.packageStatus !== "LOCKED") {
      toast(`${w.subjectName} ${w.levelCode}: paket soal masih "${pkgLabel[w.packageStatus]}", harus Terkunci agar jendela dapat berjalan`, "danger");
      return;
    }
    toast(`Jendela ${w.subjectName} ${w.levelCode} dibuka otomatis pada ${w.windowStart.slice(11, 16)} WIB`, "info");
  };

  const eventOptions = Array.from(new Map(windows.map((w) => [w.eventId, w.eventName])).entries()).map(([value, label]) => ({
    value,
    label,
  }));

  const columns: Column<ExamWindow>[] = [
    {
      key: "subjectName",
      header: "Event-mapel",
      sortable: true,
      render: (w) => (
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2 font-semibold">
            {w.subjectName} <Badge tone="gray">{w.levelCode}</Badge>
          </span>
          <span className="truncate text-xs text-ink-muted">{w.eventName}</span>
        </span>
      ),
    },
    {
      key: "windowStart",
      header: "Jendela (WIB)",
      sortable: true,
      render: (w) => (
        <span className="flex flex-col text-[13px] whitespace-nowrap">
          <span>{fmtDate(w.windowStart)}</span>
          <span className="text-xs text-ink-muted">
            {w.windowStart.slice(11, 16)}–{w.windowEnd.slice(11, 16)} · mulai s.d. {w.startClose.slice(11, 16)}
          </span>
        </span>
      ),
    },
    {
      key: "duration",
      header: "Durasi",
      align: "right",
      sortable: true,
      secondary: true,
      render: (w) => (
        <span className="tabular text-[13px]">
          {w.duration} mnt · {w.questionCount} soal
        </span>
      ),
    },
    {
      key: "packageStatus",
      header: "Paket soal",
      sortable: true,
      render: (w) => <StatusPill status={w.packageStatus} />,
    },
    {
      key: "registered",
      header: "Peserta",
      align: "right",
      sortable: true,
      render: (w) => (
        <span className="flex flex-col items-end">
          <span className="tabular font-semibold">{w.registered.toLocaleString("id-ID")}</span>
          {w.windowStatus !== "SCHEDULED" && (
            <span className="text-xs text-ink-muted">{submittedOf(w).toLocaleString("id-ID")} dikumpulkan</span>
          )}
        </span>
      ),
    },
    { key: "windowStatus", header: "Jendela", sortable: true, render: (w) => <StatusPill status={w.windowStatus} /> },
  ];

  return (
    <>
      <PageHeader
        title="Manajemen Ujian"
        subtitle="Jendela ujian per event-mapel, kesiapan paket soal, dan monitor sesi langsung pada hari ujian."
        showBack={false}
      >
        <ReminderButton />
        <AdminButton icon="refresh" onClick={() => {
          void refresh();
          toast("Data monitor diperbarui", "info");
        }}>
          Perbarui
        </AdminButton>
      </PageHeader>

      {error && (
        <Note>
          Data belum dapat dimuat: {error} Pembaruan otomatis tetap mencoba setiap 15 detik.
        </Note>
      )}

      <section aria-label="Ringkasan ujian" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Jendela dibuka" value={open.length} hint={`${upcoming.length} terjadwal`} icon="clock" tone="lime" />
        <AdminStat
          label="Paket siap (terkunci)"
          value={`${readyUpcoming}/${upcoming.length}`}
          hint={`${upcoming.length - readyUpcoming} jendela belum siap`}
          icon="lock"
          tone={readyUpcoming === upcoming.length ? "green" : "amber"}
        />
        <AdminStat label="Sesi sedang mengerjakan" value={active} hint={`Pukul ${sim.clock} WIB`} icon="user" tone="navy" />
        <AdminStat
          label="Gangguan koneksi"
          value={issues}
          hint="Offline / tidak stabil"
          icon="wifi"
          tone={issues ? "red" : "green"}
        />
      </section>

      <Segmented<View>
        id="ujian-view"
        label="Tampilan"
        value={view}
        onChange={setView}
        options={[
          { value: "monitor", label: "Monitor langsung", count: open.length },
          { value: "jendela", label: "Jendela ujian", count: windows.length },
          { value: "feedback", label: "Feedback peserta" },
        ]}
      />

      {view === "feedback" ? (
        <FeedbackList />
      ) : view === "jendela" ? (
        <DataTable
          rows={windows}
          columns={columns}
          getKey={(w) => w.id}
          searchText={(w) => `${w.subjectName} ${w.levelName} ${w.eventName}`}
          searchPlaceholder="Cari mapel atau event…"
          filters={[
            { key: "event", label: "Event", options: eventOptions, get: (w) => w.eventId },
            {
              key: "status",
              label: "Jendela",
              options: [
                { value: "SCHEDULED", label: "Terjadwal" },
                { value: "OPEN", label: "Dibuka" },
                { value: "CLOSED", label: "Ditutup" },
              ],
              get: (w) => w.windowStatus,
            },
            {
              key: "pkg",
              label: "Paket",
              options: Object.entries(pkgLabel).map(([value, label]) => ({ value, label })),
              get: (w) => w.packageStatus,
            },
            {
              key: "level",
              label: "Jenjang",
              options: [
                { value: "SD", label: "SD/MI" },
                { value: "SMP", label: "SMP/MTs" },
                { value: "SMA", label: "SMA/SMK" },
                { value: "PT", label: "Perguruan Tinggi" },
              ],
              get: (w) => w.levelCode,
            },
          ]}
          pageSize={12}
          emptyText="Tidak ada jendela ujian sesuai filter"
          exportName="jendela-ujian"
          onRowClick={(w) => (w.windowStatus === "SCHEDULED" ? openWindowInfo(w) : monitor(w))}
          rowActions={(w) => (
            <>
              {w.windowStatus === "SCHEDULED" && (
                <RowAction icon="lock" label={`Info jadwal ${w.subjectName} ${w.levelCode}`} onClick={() => openWindowInfo(w)} />
              )}
              <RowAction icon="eye" label={`Monitor ${w.subjectName} ${w.levelCode}`} onClick={() => monitor(w)} />
            </>
          )}
        />
      ) : (
        <LiveMonitor
          sim={sim}
          selected={selected}
          onSelect={setSelected}
          auto={auto}
          onAuto={setAuto}
          onRefresh={() => {
            void refresh();
            toast("Data monitor diperbarui", "info");
          }}
          onChanged={() => void refresh()}
          onShowWindows={() => setView("jendela")}
        />
      )}

      <Note>
        Data langsung dari server (waktu server {sim.clock} WIB) dan diperbarui setiap 15 detik saat &quot;Perbarui otomatis&quot; aktif.
        Pembukaan dan penutupan jendela mengikuti jadwal event; tidak ada tombol buka/tutup manual.
      </Note>
    </>
  );
}

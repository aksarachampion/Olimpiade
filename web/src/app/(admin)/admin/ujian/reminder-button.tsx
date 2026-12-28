"use client";

import { useState } from "react";
import { AdminButton, SidePanel, StatusPill, useToast } from "@/components/admin/kit";
import { Note } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";

type Preview = {
  date: string;
  pending: number;
  alreadySent: number;
  subjects: {
    competitionSubjectId: string;
    eventName: string;
    subjectName: string;
    levelName: string;
    windowStartAt: string;
    packageLocked: boolean;
    registered: number;
    alreadySent: number;
    pending: number;
  }[];
};

const fmtDay = (ymd: string) =>
  new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(new Date(iso));

/** Tombol "Kirim pengingat H-1": pratinjau jumlah penerima, lalu kirim (in-app + email, idempoten). */
export function ReminderButton() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setPreview(null);
    setError("");
    const res = await fetch("/api/admin/exams/reminders", { cache: "no-store" });
    const body = await readJson<Preview>(res);
    if (!res.ok) setError(body.error?.message ?? "Pratinjau gagal dimuat.");
    else setPreview(body);
  };

  const send = async () => {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/exams/reminders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expected: preview.pending }),
      });
      const body = await readJson<{ sent: number; emailsDelivered: number }>(res);
      if (!res.ok) {
        toast(body.error?.message ?? "Pengingat gagal dikirim.", "danger");
        await load();
        return;
      }
      toast(`Pengingat terkirim ke ${body.sent} peserta (${body.emailsDelivered} email terkirim).`);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AdminButton
        icon="bell"
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        Kirim pengingat H-1
      </AdminButton>
      <SidePanel
        open={open}
        onClose={() => setOpen(false)}
        title="Pengingat H-1"
        subtitle={preview ? `Ujian besok: ${fmtDay(preview.date)}` : "Memuat pratinjau…"}
        footer={
          <>
            <AdminButton onClick={() => setOpen(false)}>Batal</AdminButton>
            <AdminButton variant="primary" icon="send" disabled={busy || !preview || preview.pending === 0} onClick={() => void send()}>
              {busy ? "Mengirim…" : `Kirim ke ${preview?.pending ?? 0} peserta`}
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {error && <Note tone="warning">{error}</Note>}
          {preview && preview.subjects.length === 0 && (
            <p className="rounded-2xl bg-canvas p-6 text-center text-sm text-ink-muted">Tidak ada jadwal ujian besok.</p>
          )}
          {preview && preview.subjects.length > 0 && (
            <ul className="flex flex-col gap-2">
              {preview.subjects.map((s) => (
                <li key={s.competitionSubjectId} className="flex flex-col gap-1 rounded-2xl bg-canvas p-3.5">
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex flex-col">
                      <span className="font-semibold">
                        {s.subjectName} · {s.levelName}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {s.eventName} · mulai {fmtTime(s.windowStartAt)} WIB
                      </span>
                    </span>
                    {!s.packageLocked && <StatusPill status="PENDING" label="Paket belum terkunci" />}
                  </span>
                  <span className="tabular text-xs text-ink-muted">
                    {s.registered} peserta aktif · {s.alreadySent} sudah diingatkan · <span className="font-semibold text-ink">{s.pending} akan dikirim</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-ink-muted">
            Dikirim sebagai notifikasi di aplikasi dan email, berisi jadwal ujian dan tautan ke Kompetisi Saya. Peserta yang sudah
            menerima pengingat untuk mapel yang sama tidak dikirimi lagi. Pengingat juga dapat berjalan otomatis lewat cron
            /api/cron/exam-reminders.
          </p>
        </div>
      </SidePanel>
    </>
  );
}

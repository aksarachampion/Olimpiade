"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminButton, AdminStat, useToast } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Icon } from "@/components/ui/icon";
import { Note } from "@/components/ui/primitives";
import { readJson } from "@/lib/read-json";

type EventOption = { id: string; name: string; status: string };
type KisiSubject = { id: string; subject: string; level: string; hasFile: boolean; claims: number; participants: number };
type Overview = {
  kisiQuota: number;
  kisiVipCount: number;
  kisiFreeCount: number;
  granted: number;
  remaining: number;
  grantedVip: number;
  grantedFree: number;
  min: number;
  max: number;
  subjects: KisiSubject[];
};

const inputClass = "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-brand-blue";

/**
 * Kisi-kisi per mapel (Gratis & VIP):
 * - Kuota penerima per event 250–500 (pendaftar aktif terawal, Gratis maupun VIP).
 * - Jatah: Gratis 1 mapel, VIP 2 mapel, +1 tiap mapel tambahan berbayar. Peserta memilih sendiri.
 * - Admin mengunggah satu PDF per mapel event.
 */
export function KisiManager() {
  const toast = useToast();
  const [events, setEvents] = useState<EventOption[]>([]);
  const [eventId, setEventId] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [quota, setQuota] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<KisiSubject | null>(null);

  useEffect(() => {
    adminFetch<{ competitions: EventOption[] }>("/api/admin/competitions")
      .then((res) => {
        const list = res.competitions.filter((c) => c.status !== "ARCHIVED");
        setEvents(list);
        setEventId((current) => current || list.find((c) => c.status === "PUBLISHED")?.id || list[0]?.id || "");
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const res = await adminFetch<Overview>(`/api/admin/kisi?competitionId=${id}`);
      setData(res);
      setQuota(String(res.kisiQuota));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(eventId), 0);
    return () => window.clearTimeout(t);
  }, [eventId, load]);

  const quotaNumber = Number(quota);
  const quotaInvalid = !data || !Number.isInteger(quotaNumber) || quotaNumber < data.min || quotaNumber > data.max;

  const saveQuota = async () => {
    if (!data || quotaInvalid) return;
    setSaving(true);
    try {
      const res = await adminFetch<{ newlyGranted: number }>(`/api/admin/kisi?competitionId=${eventId}`, "PATCH", {
        kisiQuota: quotaNumber,
        kisiVipCount: data.kisiVipCount,
        kisiFreeCount: data.kisiFreeCount,
      });
      toast(`Kuota kisi-kisi disimpan${res.newlyGranted ? ` · ${res.newlyGranted} peserta baru mendapat hak` : ""}.`, "success");
      await load(eventId);
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setSaving(false);
    }
  };

  const pickFile = (s: KisiSubject) => {
    uploadTarget.current = s;
    fileInput.current?.click();
  };

  const upload = async (file: File | undefined) => {
    const target = uploadTarget.current;
    if (fileInput.current) fileInput.current.value = "";
    if (!file || !target) return;
    if (file.type !== "application/pdf" || file.size > 20 * 1024 * 1024) { toast("Kisi-kisi harus PDF maksimal 20 MB.", "danger"); return; }
    setUploadingId(target.id);
    try {
      const form = new FormData();
      form.set("competitionSubjectId", target.id);
      form.set("file", file);
      const res = await fetch("/api/admin/kisi/files", { method: "POST", body: form });
      const body = await readJson<{ notified?: number }>(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Kisi-kisi gagal diunggah.");
      toast(`Kisi-kisi ${target.subject} (${target.level}) terpasang${body.notified ? ` · ${body.notified} peserta diberi tahu` : ""}.`, "success");
      await load(eventId);
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setUploadingId("");
    }
  };

  const remove = async (s: KisiSubject) => {
    if (!window.confirm(`Lepas berkas kisi-kisi ${s.subject} (${s.level})? Peserta tidak bisa mengunduhnya sampai diunggah lagi.`)) return;
    setUploadingId(s.id);
    try {
      await adminFetch(`/api/admin/kisi/files?competitionSubjectId=${s.id}`, "DELETE");
      toast(`Berkas kisi-kisi ${s.subject} dilepas.`, "warning");
      await load(eventId);
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setUploadingId("");
    }
  };

  const ready = data?.subjects.filter((s) => s.hasFile).length ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <Note>
        Kisi-kisi untuk <b>semua peserta (Gratis & VIP)</b> dengan kuota terbatas per event ({data?.min ?? 250}–{data?.max ?? 500} peserta pertama yang pendaftarannya aktif).
        Peserta memilih sendiri mapelnya: <b>Gratis 1 mapel</b>, <b>VIP 2 mapel</b>, dan <b>+1 mapel untuk setiap mapel tambahan berbayar</b> (+Rp10.000).
        Unggah satu PDF untuk tiap mapel di bawah.
      </Note>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[240px] flex-1 flex-col gap-1.5 text-xs font-semibold text-ink-muted">Event
          <select className={inputClass} value={eventId} onChange={(e) => setEventId(e.target.value)}>
            {events.length === 0 && <option value="">Belum ada event</option>}
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <AdminButton icon="refresh" onClick={() => void load(eventId)} disabled={!eventId}>Muat ulang</AdminButton>
      </div>

      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AdminStat label="Kuota penerima" value={data.kisiQuota} hint={`Rentang ${data.min}–${data.max}`} icon="star" tone="navy" />
            <AdminStat label="Sudah mendapat hak" value={data.granted} hint={`Gratis ${data.grantedFree} · VIP ${data.grantedVip}`} icon="user" tone="blue" />
            <AdminStat label="Sisa kuota" value={data.remaining} hint="Untuk pendaftar aktif berikutnya" icon="clock" tone="green" />
            <AdminStat label="Mapel siap" value={`${ready}/${data.subjects.length}`} hint="Berkas PDF terpasang" icon="book" tone={ready === data.subjects.length ? "green" : "amber"} />
          </div>

          <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sm sm:p-5" aria-label="Kuota kisi-kisi">
            <h3 className="text-sm font-semibold">Kuota kisi-kisi event ini</h3>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex w-40 flex-col gap-1.5 text-xs font-semibold text-ink-muted">Jumlah peserta
                <input className={inputClass} inputMode="numeric" value={quota} onChange={(e) => setQuota(e.target.value.replace(/\D/g, ""))} />
              </label>
              <AdminButton variant="primary" icon="check" disabled={saving || quotaInvalid || quotaNumber === data.kisiQuota} onClick={() => void saveQuota()}>
                {saving ? "Menyimpan…" : "Simpan kuota"}
              </AdminButton>
            </div>
            <p className="text-xs text-ink-muted">
              {quotaInvalid ? <span className="text-danger">Kuota harus {data.min}–{data.max} dan tidak kurang dari yang sudah diberikan ({data.granted}).</span>
                : "Menaikkan kuota langsung memberi hak ke pendaftar aktif berikutnya. Hak yang sudah diberikan tidak dicabut."}
            </p>
          </section>

          <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-sm sm:p-5" aria-label="Berkas kisi-kisi per mapel">
            <h3 className="text-sm font-semibold">Berkas kisi-kisi per mapel</h3>
            {data.subjects.length === 0 ? (
              <p className="text-sm text-ink-muted">Event ini belum punya jadwal mapel.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-line-soft">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-canvas text-xs text-ink-muted">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Mapel</th>
                      <th className="px-3 py-2.5 text-right font-medium">Peserta</th>
                      <th className="px-3 py-2.5 text-right font-medium">Memilih kisi</th>
                      <th className="px-3 py-2.5 font-medium">Berkas</th>
                      <th className="px-3 py-2.5 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.subjects.map((s) => (
                      <tr key={s.id} className="border-t border-line-soft">
                        <td className="px-3 py-2.5"><b>{s.subject}</b> <span className="text-ink-muted">· {s.level}</span></td>
                        <td className="tabular px-3 py-2.5 text-right">{s.participants}</td>
                        <td className="tabular px-3 py-2.5 text-right">{s.claims}</td>
                        <td className="px-3 py-2.5">
                          {s.hasFile
                            ? <a href={`/api/admin/kisi/files?competitionSubjectId=${s.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-success hover:underline"><Icon name="check" size={14} /> Terpasang</a>
                            : <span className="font-semibold text-warning">Belum ada</span>}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="flex justify-end gap-1.5">
                            <AdminButton icon="plus" disabled={!!uploadingId} onClick={() => pickFile(s)}>
                              {uploadingId === s.id ? "Mengunggah…" : s.hasFile ? "Ganti PDF" : "Unggah PDF"}
                            </AdminButton>
                            {s.hasFile && <AdminButton variant="ghost" icon="trash" disabled={!!uploadingId} onClick={() => void remove(s)}>Lepas</AdminButton>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <input ref={fileInput} type="file" accept="application/pdf" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
          </section>
        </>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, DataTable, Field, SidePanel, StatusPill, TextInput, Toggle, fmtDate, useToast, type Column } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";

type EventOption = { id: string; name: string; status: string };
type KeyRow = {
  id: string;
  code: string;
  label: string | null;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
  subject: string | null;
};
type SubjectRow = { id: string; name: string; published: boolean; questions: number; explained: number; unlocks: number };
type Data = { keys: KeyRow[]; subjects: SubjectRow[] };
type Draft = { competitionSubjectId: string; count: string; maxUses: string; label: string; expiresAt: string; touched: boolean };

const selectClass = "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-brand-blue";

/**
 * Pembahasan soal:
 * - Peserta VIP membuka pembahasan mapel yang ia ikuti setelah hasil diumumkan.
 * - Peserta Gratis membukanya dengan kunci yang dibuat di sini lalu dibagikan panitia.
 * - Isi pembahasan diambil dari kolom "Pembahasan" tiap soal di Bank Soal.
 */
export function PembahasanManager() {
  const toast = useToast();
  const [events, setEvents] = useState<EventOption[]>([]);
  const [eventId, setEventId] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string[]>([]);

  useEffect(() => {
    adminFetch<{ competitions: EventOption[] }>("/api/admin/competitions")
      .then((res) => {
        const list = res.competitions.filter((c) => c.status !== "ARCHIVED");
        setEvents(list);
        setEventId((current) => current || list.find((c) => c.status === "PUBLISHED" || c.status === "ONGOING" || c.status === "COMPLETED")?.id || list[0]?.id || "");
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    try {
      setData(await adminFetch<Data>(`/api/admin/pembahasan/keys?competitionId=${id}`));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(eventId), 0);
    return () => window.clearTimeout(t);
  }, [eventId, load]);

  const count = Number(draft?.count);
  const maxUses = Number(draft?.maxUses);
  const draftErrors = draft
    ? {
        count: Number.isInteger(count) && count >= 1 && count <= 200 ? "" : "Jumlah kunci 1–200",
        maxUses: Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= 100000 ? "" : "Batas pemakaian minimal 1",
      }
    : null;

  const create = async () => {
    if (!draft || !draftErrors) return;
    if (draftErrors.count || draftErrors.maxUses) { setDraft({ ...draft, touched: true }); return; }
    setBusy(true);
    try {
      const res = await adminFetch<{ keys: { id: string; code: string }[] }>("/api/admin/pembahasan/keys", "POST", {
        competitionId: eventId,
        competitionSubjectId: draft.competitionSubjectId || null,
        count,
        maxUses,
        label: draft.label.trim() || undefined,
        expiresAt: draft.expiresAt ? new Date(`${draft.expiresAt}T23:59:59+07:00`).toISOString() : null,
      });
      setCreated(res.keys.map((k) => k.code));
      setDraft(null);
      toast(`${res.keys.length} kunci pembahasan dibuat.`, "success");
      await load(eventId);
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const setActive = async (k: KeyRow, isActive: boolean) => {
    try {
      await adminFetch(`/api/admin/pembahasan/keys/${k.id}`, "PATCH", { isActive });
      toast(`Kunci ${k.code} ${isActive ? "diaktifkan" : "dinonaktifkan"}.`, isActive ? "success" : "warning");
      await load(eventId);
    } catch (e) {
      toast(errorMessage(e), "danger");
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} disalin.`, "info");
    } catch {
      toast("Tidak bisa menyalin otomatis; salin manual.", "warning");
    }
  };

  const keyColumns: Column<KeyRow>[] = [
    { key: "code", header: "Kunci", sortable: true, value: (k) => k.code, render: (k) => <button type="button" onClick={() => void copy(k.code, "Kunci")} className="tabular font-mono text-sm font-semibold hover:underline" title="Salin kunci">{k.code}</button> },
    { key: "subject", header: "Berlaku untuk", sortable: true, value: (k) => k.subject ?? "Semua mapel" },
    { key: "uses", header: "Dipakai", align: "right", sortable: true, value: (k) => k.usedCount, render: (k) => <span className="tabular">{k.usedCount} / {k.maxUses}</span> },
    { key: "label", header: "Catatan", secondary: true, value: (k) => k.label ?? "" },
    { key: "expires", header: "Kedaluwarsa", secondary: true, value: (k) => (k.expiresAt ? fmtDate(k.expiresAt) : "—") },
    {
      key: "status",
      header: "Status",
      value: (k) => (k.isActive ? "Aktif" : "Nonaktif"),
      render: (k) => {
        const exhausted = k.usedCount >= k.maxUses;
        const expired = !!k.expiresAt && Date.parse(k.expiresAt) < Date.now();
        return (
          <span className="flex items-center gap-2">
            <Toggle checked={k.isActive} onChange={(v) => void setActive(k, v)} label={`${k.isActive ? "Nonaktifkan" : "Aktifkan"} ${k.code}`} />
            {exhausted ? <StatusPill status="CLOSED" label="Habis" /> : expired ? <StatusPill status="CLOSED" label="Kedaluwarsa" /> : null}
          </span>
        );
      },
    },
  ];

  const activeKeys = data?.keys.filter((k) => k.isActive && k.usedCount < k.maxUses).length ?? 0;
  const totalUnlocks = data?.subjects.reduce((sum, s) => sum + s.unlocks, 0) ?? 0;

  return (
    <>
      <PageHeader title="Pembahasan Soal" subtitle="Peserta VIP otomatis bisa membuka pembahasan; peserta Gratis memakai kunci dari panitia." showBack={false}>
        <AdminButton variant="primary" icon="plus" disabled={!eventId} onClick={() => setDraft({ competitionSubjectId: "", count: "1", maxUses: "1", label: "", expiresAt: "", touched: false })}>
          Buat kunci
        </AdminButton>
      </PageHeader>

      <Note>
        Pembahasan tampil di halaman <b>Hasil</b> peserta setelah ranking mapel dipublikasikan, hanya untuk mapel yang ia ikuti. Isinya diambil dari kolom
        &quot;Pembahasan&quot; di Bank Soal. <b>VIP</b>: langsung terbuka. <b>Gratis</b>: masukkan kunci; satu pemakaian membuka satu mapel untuk satu peserta.
      </Note>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[240px] flex-1 flex-col gap-1.5 text-xs font-semibold text-ink-muted">Event
          <select className={selectClass} value={eventId} onChange={(e) => { setEventId(e.target.value); setCreated([]); }}>
            {events.length === 0 && <option value="">Belum ada event</option>}
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <AdminButton icon="refresh" disabled={!eventId} onClick={() => void load(eventId)}>Muat ulang</AdminButton>
      </div>

      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {created.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border border-success bg-success-soft p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-sm text-success">{created.length} kunci baru — bagikan ke peserta Gratis</b>
            <AdminButton icon="layers" onClick={() => void copy(created.join("\n"), "Semua kunci")}>Salin semua</AdminButton>
          </div>
          <p className="tabular font-mono text-sm break-words">{created.join("  ·  ")}</p>
        </section>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <AdminStat label="Kunci masih bisa dipakai" value={activeKeys} hint={`dari ${data.keys.length} kunci`} icon="lock" tone="blue" />
            <AdminStat label="Pembahasan dibuka (kunci)" value={totalUnlocks} hint="Peserta Gratis × mapel" icon="check" tone="green" />
            <AdminStat label="Mapel sudah diumumkan" value={`${data.subjects.filter((s) => s.published).length}/${data.subjects.length}`} hint="Pembahasan bisa dibuka" icon="medal" tone="navy" />
          </div>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Kelengkapan pembahasan per mapel</h2>
            <div className="overflow-x-auto rounded-2xl border border-line-soft bg-surface">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-canvas text-xs text-ink-muted">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Mapel</th>
                    <th className="px-3 py-2.5 font-medium">Hasil</th>
                    <th className="px-3 py-2.5 text-right font-medium">Soal berpembahasan</th>
                    <th className="px-3 py-2.5 text-right font-medium">Dibuka dengan kunci</th>
                  </tr>
                </thead>
                <tbody>
                  {data.subjects.map((s) => (
                    <tr key={s.id} className="border-t border-line-soft">
                      <td className="px-3 py-2.5 font-medium">{s.name}</td>
                      <td className="px-3 py-2.5">{s.published ? <StatusPill status="APPROVED" label="Diumumkan" /> : <StatusPill status="DRAFT" label="Belum" />}</td>
                      <td className="tabular px-3 py-2.5 text-right">
                        <span className={s.questions > 0 && s.explained < s.questions ? "font-semibold text-warning" : ""}>{s.explained}/{s.questions}</span>
                      </td>
                      <td className="tabular px-3 py-2.5 text-right">{s.unlocks}</td>
                    </tr>
                  ))}
                  {data.subjects.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-ink-muted">Event ini belum punya jadwal mapel.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Kunci pembahasan</h2>
            <DataTable
              rows={data.keys}
              columns={keyColumns}
              getKey={(k) => k.id}
              searchText={(k) => `${k.code} ${k.label ?? ""} ${k.subject ?? ""}`}
              searchPlaceholder="Cari kunci atau catatan…"
              pageSize={20}
              emptyText="Belum ada kunci pembahasan untuk event ini."
              exportName="kunci-pembahasan"
            />
          </section>
        </>
      )}

      <SidePanel
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="Buat kunci pembahasan"
        subtitle="Kunci dibagikan ke peserta Gratis untuk membuka pembahasan."
        footer={
          draft && (
            <>
              <AdminButton onClick={() => setDraft(null)}>Batal</AdminButton>
              <AdminButton variant="primary" icon="check" disabled={busy} onClick={() => void create()}>{busy ? "Membuat…" : "Buat kunci"}</AdminButton>
            </>
          )
        }
      >
        {draft && draftErrors && (
          <div className="flex flex-col gap-4">
            <Field label="Berlaku untuk mapel">
              {(id) => (
                <select id={id} className={selectClass} value={draft.competitionSubjectId} onChange={(e) => setDraft({ ...draft, competitionSubjectId: e.target.value })}>
                  <option value="">Semua mapel di event ini</option>
                  {data?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Jumlah kunci" hint={draft.touched && draftErrors.count ? <span className="text-danger">{draftErrors.count}</span> : "1–200 kunci unik"}>
                {(id) => <TextInput id={id} inputMode="numeric" value={draft.count} onChange={(e) => setDraft({ ...draft, count: e.target.value.replace(/\D/g, "") })} />}
              </Field>
              <Field label="Batas pemakaian / kunci" hint={draft.touched && draftErrors.maxUses ? <span className="text-danger">{draftErrors.maxUses}</span> : "1 = sekali pakai"}>
                {(id) => <TextInput id={id} inputMode="numeric" value={draft.maxUses} onChange={(e) => setDraft({ ...draft, maxUses: e.target.value.replace(/\D/g, "") })} />}
              </Field>
            </div>
            <Field label="Catatan (opsional)" hint="Mis. dijual Rp10.000, hadiah giveaway, grup WA.">
              {(id) => <TextInput id={id} maxLength={80} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />}
            </Field>
            <Field label="Kedaluwarsa (opsional)" hint="Berlaku sampai akhir hari tersebut (WIB).">
              {(id) => <TextInput id={id} type="date" value={draft.expiresAt} onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })} />}
            </Field>
          </div>
        )}
      </SidePanel>
    </>
  );
}

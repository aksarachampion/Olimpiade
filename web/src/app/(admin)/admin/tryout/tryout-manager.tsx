"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, Field, Segmented, SelectInput, StatusPill, TextInput, useToast } from "@/components/admin/kit";
import { durationLabel } from "@/lib/tryout";

type Run = { id: string; version: number; viable: boolean; respondents: number; reasons: string[]; createdAt: string; algorithmVersion: string };
type Item = { questionNumber: number; a: number | null; b: number | null; seA: number | null; seB: number | null; responses: number; correct: number; status: string };
type Subtest = { order: number; name: string; subjectName: string; questions: number; seconds: number; pool: { id: string; content: string; difficulty: string }[] };
type Pack = { id: string; name: string; eventCount: number; subtests: string[][] };
type Subject = { id: string; name: string; sessions: number; run: Run | null };
type Tryout = { id: string; name: string; status: string; subtests: Subject[]; rankings: { id: string; version: number; status: string; participantCount: number }[] };
type Data = { subtests: Subtest[]; packages: Pack[]; tryouts: Tryout[]; regular: Subject[] };
type Tab = "paket" | "kalibrasi";

const emptyLists = () => Array.from({ length: 7 }, () => [] as string[]);

async function api<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result?.error?.message ?? "Permintaan gagal.");
  return result as T;
}

export function TryoutManager() {
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("paket");
  const [draft, setDraft] = useState<{ id?: string; name: string; subtests: string[][] }>({ name: "", subtests: emptyLists() });
  const [openSubtest, setOpenSubtest] = useState(1);
  const [detail, setDetail] = useState<{ id: string; name: string; items: Item[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await api<Data>("/api/admin/irt")); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Data gagal dimuat.", "danger"); }
  }, [toast]);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);

  const run = async <T,>(body: unknown, message: (result: T) => string) => {
    setBusy(true);
    try { const result = await api<T>("/api/admin/irt", body); toast(message(result)); await load(); return result; }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Gagal.", "danger"); return null; }
    finally { setBusy(false); }
  };

  const savePackage = async () => {
    const saved = await run<{ id: string }>({ action: "savePackage", package: draft }, () => "Paket tersimpan.");
    if (saved) setDraft((d) => ({ ...d, id: saved.id }));
  };

  const calibrate = (id: string) =>
    run<{ viable: boolean; reasons: string[] }>({ action: "calibrate", competitionSubjectId: id }, (r) => (r.viable ? "Kalibrasi berhasil, skor IRT tersimpan." : `Kalibrasi tidak layak: ${r.reasons.join(" ")}`));

  const showItems = async (subject: Subject) => {
    try {
      const result = await api<{ runs: (Run & { items: Item[] })[] }>(`/api/admin/irt?competitionSubjectId=${subject.id}`);
      setDetail({ id: subject.id, name: subject.name, items: result.runs[0]?.items ?? [] });
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Gagal memuat parameter.", "danger"); }
  };

  const toggle = (order: number, id: string) =>
    setDraft((d) => ({ ...d, subtests: d.subtests.map((list, i) => (i !== order - 1 ? list : list.includes(id) ? list.filter((x) => x !== id) : [...list, id])) }));

  const subjectRow = (s: Subject) => (
    <li key={s.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-3">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">{s.name}</span>
        <span className="text-xs text-ink-muted">
          {s.sessions} sesi · {s.run ? `v${s.run.version} · ${s.run.respondents} responden · ${s.run.viable ? "layak" : `tidak layak: ${s.run.reasons.join(" ")}`}` : "belum dikalibrasi"}
        </span>
      </span>
      {s.run && <AdminButton onClick={() => void showItems(s)}>Parameter butir</AdminButton>}
      <AdminButton disabled={busy} onClick={() => void calibrate(s.id)}>Kalibrasi IRT</AdminButton>
    </li>
  );

  if (!data) return <p className="p-6 text-sm text-ink-muted" role="status">Memuat…</p>;
  const subtest = data.subtests[openSubtest - 1]!;
  const chosen = draft.subtests[openSubtest - 1]!;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Try Out & IRT" subtitle="Paket soal Try Out, kalibrasi IRT 2PL, dan peringkat Try Out" showSearch={false} />
      <Segmented<Tab> id="tryout-tab" label="Bagian Try Out" value={tab} onChange={setTab} options={[{ value: "paket", label: "Paket soal" }, { value: "kalibrasi", label: "Kalibrasi & peringkat" }]} />

      {tab === "paket" ? (
        <section className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5">
          <p className="text-sm text-ink-muted">Input soal tetap lewat Bank Soal, pada mapel SMA berawalan “TO ·”. Hanya soal berstatus Disetujui yang bisa dipilih.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paket">
              {(id) => (
                <SelectInput
                  id={id}
                  value={draft.id ?? ""}
                  onChange={(e) => {
                    const pack = data.packages.find((p) => p.id === e.target.value);
                    setDraft(pack ? { id: pack.id, name: pack.name, subtests: pack.subtests } : { name: "", subtests: emptyLists() });
                  }}
                  options={[{ value: "", label: "Paket baru" }, ...data.packages.map((p) => ({ value: p.id, label: `${p.name} (${p.subtests.flat().length}/160 · ${p.eventCount} event)` }))]}
                />
              )}
            </Field>
            <Field label="Nama paket">{(id) => <TextInput id={id} value={draft.name} maxLength={60} placeholder="Paket A" onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />}</Field>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.subtests.map((s) => (
              <AdminButton key={s.order} variant={s.order === openSubtest ? "primary" : "secondary"} onClick={() => setOpenSubtest(s.order)}>
                {s.order}. {s.name} {draft.subtests[s.order - 1]!.length}/{s.questions}
              </AdminButton>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{subtest.subjectName}</span>
            <span className="text-ink-muted">{subtest.questions} soal · {durationLabel(subtest.seconds)} · {subtest.pool.length} soal disetujui</span>
            <AdminButton onClick={() => setDraft((d) => ({ ...d, subtests: d.subtests.map((list, i) => (i !== openSubtest - 1 ? list : [...list, ...subtest.pool.map((q) => q.id).filter((id) => !list.includes(id))].slice(0, subtest.questions))) }))}>
              Lengkapi otomatis
            </AdminButton>
          </div>
          <ul className="max-h-[420px] overflow-y-auto rounded-2xl border border-line">
            {subtest.pool.length === 0 && <li className="p-4 text-sm text-ink-muted">Belum ada soal disetujui untuk subtes ini.</li>}
            {subtest.pool.map((q) => (
              <li key={q.id} className="border-b border-line-soft last:border-b-0">
                <label className="flex cursor-pointer items-start gap-3 p-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={chosen.includes(q.id)} disabled={!chosen.includes(q.id) && chosen.length >= subtest.questions} onChange={() => toggle(openSubtest, q.id)} />
                  <span className="min-w-0 flex-1">{q.content}</span>
                </label>
              </li>
            ))}
          </ul>
          <div><AdminButton disabled={busy || draft.name.trim().length < 2} onClick={() => void savePackage()}>Simpan paket</AdminButton></div>
        </section>
      ) : (
        <>
          <section className="rounded-3xl border border-line bg-surface p-5">
            <h2 className="text-base font-bold">Reguler IRT</h2>
            <p className="text-xs text-ink-muted">Setelah kalibrasi layak, hitung dan publikasikan peringkat di menu Ranking seperti biasa.</p>
            <ul className="mt-2">{data.regular.length ? data.regular.map(subjectRow) : <li className="py-3 text-sm text-ink-muted">Belum ada event Reguler IRT.</li>}</ul>
          </section>
          {data.tryouts.map((event) => (
            <section key={event.id} className="rounded-3xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-bold">{event.name}</h2><StatusPill status={event.status} /></div>
              <ul className="mt-2">{event.subtests.map(subjectRow)}</ul>
              <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
                <div><AdminButton disabled={busy || event.subtests.length !== 7} onClick={() => void run({ action: "rankTryout", competitionId: event.id }, () => "Peringkat Try Out dihitung.")}>Hitung peringkat gabungan</AdminButton></div>
                {event.rankings.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-3 text-sm">
                    <span>Versi {r.version} · {r.participantCount} peserta</span>
                    <StatusPill status={r.status} />
                    {r.status === "DRAFT" && <AdminButton disabled={busy} onClick={() => void run({ action: "publishTryout", runId: r.id }, () => "Peringkat dipublikasikan.")}>Publikasikan</AdminButton>}
                  </div>
                ))}
              </div>
            </section>
          ))}
          {detail && (
            <section className="overflow-x-auto rounded-3xl border border-line bg-surface p-5">
              <h2 className="text-base font-bold">Parameter butir · {detail.name}</h2>
              <table className="mt-2 w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-ink-muted"><tr>{["No", "a (daya beda)", "SE a", "b (kesulitan)", "SE b", "Benar/Respons", "Status"].map((h) => <th key={h} className="py-1 pr-3">{h}</th>)}</tr></thead>
                <tbody className="tabular">
                  {detail.items.map((i) => (
                    <tr key={i.questionNumber} className="border-t border-line-soft">
                      <td className="py-1 pr-3">{i.questionNumber}</td>
                      {[i.a, i.seA, i.b, i.seB].map((v, k) => <td key={k} className="pr-3">{v === null ? "–" : v.toFixed(3)}</td>)}
                      <td className="pr-3">{i.correct}/{i.responses}</td>
                      <td>{i.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}

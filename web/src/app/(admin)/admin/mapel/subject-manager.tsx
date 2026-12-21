"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, ConfirmDialog, DataTable, Field, Segmented, SidePanel, StatusPill, TextArea, TextInput, Toggle, useToast, type Column } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";
import { isCatalogSubject, isCustomSubjectCode } from "@/lib/subject-catalog";

/* ---------- Tipe data dari /api/admin/master/subjects ---------- */

type Level = { id: string; code: string; name: string; isActive: boolean };
type Subject = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  educationLevelId: string;
  educationLevel: { id: string; code: string; name: string };
  _count: { competitionSubjects: number; questions: number };
};

const official = (s: Subject) => isCatalogSubject(s.educationLevel.code, s.name);
const custom = (s: Subject) => isCustomSubjectCode(s.code);
const usable = (s: Subject) => official(s) || custom(s);

export function SubjectManager() {
  const toast = useToast();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [level, setLevel] = useState("ALL");
  const [toggle, setToggle] = useState<Subject | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<{ name: string; description: string; levelIds: string[]; touched: boolean } | null>(null);
  const [editing, setEditing] = useState<{ subject: Subject; name: string; description: string } | null>(null);
  const [removing, setRemoving] = useState<Subject | null>(null);

  const submitEdit = async () => {
    if (!editing || editing.name.trim().length < 2) return;
    const s = editing.subject;
    setBusy(true);
    try {
      await adminFetch(`/api/admin/master/subjects/${s.id}`, "PATCH", {
        educationLevelId: s.educationLevelId,
        code: s.code,
        name: editing.name.trim(),
        description: editing.description.trim() || undefined,
        sortOrder: s.sortOrder,
        isActive: s.isActive,
      });
      toast(`${editing.name.trim()} (${s.educationLevel.name}) diperbarui`, "success");
      setEditing(null);
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: Subject) => {
    setBusy(true);
    try {
      await adminFetch(`/api/admin/master/subjects/${s.id}`, "DELETE");
      toast(`${s.name} (${s.educationLevel.name}) dihapus`, "warning");
      setRemoving(null);
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const addErrors = adding
    ? { name: adding.name.trim().length < 2 ? "Nama mapel minimal 2 karakter" : "", levels: adding.levelIds.length ? "" : "Pilih minimal satu jenjang" }
    : null;
  const submitAdd = async () => {
    if (!adding || !addErrors) return;
    if (addErrors.name || addErrors.levels) { setAdding({ ...adding, touched: true }); return; }
    setBusy(true);
    try {
      const res = await adminFetch<{ subjects: Subject[] }>("/api/admin/master/subjects", "POST", {
        name: adding.name.trim(),
        description: adding.description.trim() || undefined,
        levelIds: adding.levelIds,
      });
      toast(`${adding.name.trim()} ditambahkan untuk ${res.subjects.length} jenjang`, "success");
      setAdding(null);
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminFetch<{ subjects: Subject[]; levels: Level[] }>("/api/admin/master/subjects");
      setSubjects(res.subjects);
      setLevels(res.levels);
      setLoaded(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data dari server saat halaman dibuka
    void load();
  }, [load]);

  const setActive = async (s: Subject) => {
    setBusy(true);
    try {
      await adminFetch(`/api/admin/master/subjects/${s.id}`, "PATCH", {
        educationLevelId: s.educationLevelId,
        code: s.code,
        name: s.name,
        description: s.description ?? undefined,
        sortOrder: s.sortOrder,
        isActive: !s.isActive,
      });
      toast(s.isActive ? `${s.name} (${s.educationLevel.name}) dinonaktifkan` : `${s.name} (${s.educationLevel.name}) diaktifkan`, s.isActive ? "warning" : "success");
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const rows = level === "ALL" ? subjects : subjects.filter((s) => s.educationLevelId === level);

  const columns: Column<Subject>[] = [
    {
      key: "name",
      header: "Mata pelajaran",
      sortable: true,
      value: (s) => s.name,
      render: (s) => (
        <span className="flex flex-col">
          <span className="font-medium">{s.name}</span>
          <span className="font-mono text-xs text-ink-muted">{s.code}</span>
        </span>
      ),
    },
    { key: "level", header: "Jenjang", sortable: true, value: (s) => s.educationLevel.name },
    {
      key: "catalog",
      header: "Katalog event",
      value: (s) => (official(s) ? "Resmi" : custom(s) ? "Tambahan admin" : "Di luar katalog"),
      render: (s) => (official(s) ? <StatusPill status="APPROVED" label="Resmi" /> : custom(s) ? <StatusPill status="ACTIVE" label="Tambahan admin" /> : <StatusPill status="CLOSED" label="Di luar katalog" />),
    },
    { key: "events", header: "Dipakai event", align: "right", sortable: true, value: (s) => s._count.competitionSubjects, className: "tabular" },
    { key: "questions", header: "Butir soal", align: "right", sortable: true, value: (s) => s._count.questions, className: "tabular" },
    {
      key: "active",
      header: "Aktif",
      value: (s) => (s.isActive ? "Ya" : "Tidak"),
      render: (s) => <Toggle checked={s.isActive} onChange={() => setToggle(s)} label={`${s.isActive ? "Nonaktifkan" : "Aktifkan"} ${s.name} ${s.educationLevel.name}`} />,
    },
    {
      key: "actions",
      header: "Aksi",
      align: "right",
      value: () => "",
      render: (s) =>
        custom(s) ? (
          <span className="flex justify-end gap-1.5">
            <AdminButton variant="ghost" icon="edit" onClick={() => setEditing({ subject: s, name: s.name, description: s.description ?? "" })}>Edit</AdminButton>
            <AdminButton variant="ghost" icon="trash" disabled={busy} onClick={() => setRemoving(s)}>Hapus</AdminButton>
          </span>
        ) : (
          <span className="text-xs text-ink-muted">Bawaan · tidak bisa dihapus</span>
        ),
    },
  ];

  return (
    <>
      <PageHeader title="Mata Pelajaran" subtitle="Mapel per jenjang beserta pemakaiannya di event dan bank soal." showBack={false}>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
        <AdminButton variant="primary" icon="plus" onClick={() => setAdding({ name: "", description: "", levelIds: [], touched: false })}>
          Tambah mapel
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan mapel" className="grid gap-4 sm:grid-cols-3">
        <AdminStat label="Mapel aktif" value={loaded ? subjects.filter((s) => s.isActive).length : "…"} hint={`dari ${subjects.length} mapel`} icon="book" tone="blue" />
        <AdminStat label="Bisa dipakai event" value={loaded ? subjects.filter(usable).length : "…"} hint="Resmi + tambahan admin" icon="check" tone="green" />
        <AdminStat label="Dipakai di event" value={loaded ? subjects.filter((s) => s._count.competitionSubjects > 0).length : "…"} hint="Mapel dengan jadwal event" icon="calendar" tone="navy" />
      </section>

      <Note>
        Form event menawarkan mapel dari daftar resmi per jenjang dan mapel yang ditambahkan lewat tombol &quot;Tambah mapel&quot;. Satu mapel bisa dibuat untuk
        beberapa jenjang sekaligus (mis. SMA + Universitas); tiap jenjang tetap punya ranking sendiri. Mapel tambahan admin bisa diedit &amp; dihapus (selama belum
        dipakai event/soal); mapel bawaan tidak bisa dihapus, cukup dinonaktifkan. Mapel &quot;di luar katalog&quot; adalah data lama/contoh yang tidak muncul di form event.
      </Note>

      <Segmented
        id="mapel-level"
        label="Jenjang"
        value={level}
        onChange={setLevel}
        options={[{ value: "ALL", label: "Semua", count: subjects.length }, ...levels.map((l) => ({ value: l.id, label: l.name, count: subjects.filter((s) => s.educationLevelId === l.id).length }))]}
      />

      {error ? (
        <Note tone="warning">
          Gagal memuat mapel: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getKey={(s) => s.id}
          searchText={(s) => `${s.name} ${s.code} ${s.educationLevel.name}`}
          searchPlaceholder="Cari mapel atau kode…"
          filters={[
            {
              key: "catalog",
              label: "Katalog",
              options: [
                { value: "y", label: "Resmi" },
                { value: "c", label: "Tambahan admin" },
                { value: "n", label: "Di luar katalog" },
              ],
              get: (s) => (official(s) ? "y" : custom(s) ? "c" : "n"),
            },
          ]}
          pageSize={20}
          emptyText={loading ? "Memuat mapel…" : "Belum ada mapel"}
          exportName="mata-pelajaran"
        />
      )}

      <SidePanel
        open={adding !== null}
        onClose={() => setAdding(null)}
        title="Tambah mata pelajaran"
        subtitle="Pilih satu atau beberapa jenjang; mapel dibuat untuk tiap jenjang yang dicentang."
        footer={
          adding && (
            <>
              <AdminButton onClick={() => setAdding(null)}>Batal</AdminButton>
              <AdminButton variant="primary" icon="check" disabled={busy} onClick={() => void submitAdd()}>
                {busy ? "Menyimpan…" : "Simpan mapel"}
              </AdminButton>
            </>
          )
        }
      >
        {adding && addErrors && (
          <div className="flex flex-col gap-4">
            <Field label="Nama mapel" hint={adding.touched && addErrors.name ? <span className="text-danger">{addErrors.name}</span> : "Mis. Astronomi, Ekonomi, Bahasa Jepang."}>
              {(id) => <TextInput id={id} value={adding.name} maxLength={80} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />}
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">Jenjang (boleh lebih dari satu)</legend>
              <div className="grid grid-cols-2 gap-2">
                {levels.filter((l) => l.isActive).map((l) => {
                  const checked = adding.levelIds.includes(l.id);
                  return (
                    <label key={l.id} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line-soft px-3 text-sm hover:bg-canvas">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setAdding({ ...adding, levelIds: checked ? adding.levelIds.filter((x) => x !== l.id) : [...adding.levelIds, l.id] })}
                        className="size-4 accent-[var(--color-brand-blue)]"
                      />
                      {l.name}
                    </label>
                  );
                })}
              </div>
              {adding.touched && addErrors.levels && <span className="text-xs text-danger">{addErrors.levels}</span>}
            </fieldset>
            <Field label="Deskripsi (opsional)">
              {(id) => <TextArea id={id} rows={3} maxLength={500} value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} />}
            </Field>
          </div>
        )}
      </SidePanel>

      <SidePanel
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Edit ${editing.subject.name}` : "Edit mapel"}
        subtitle={editing ? `Jenjang ${editing.subject.educationLevel.name}` : undefined}
        footer={
          editing && (
            <>
              <AdminButton onClick={() => setEditing(null)}>Batal</AdminButton>
              <AdminButton variant="primary" icon="check" disabled={busy || editing.name.trim().length < 2} onClick={() => void submitEdit()}>
                {busy ? "Menyimpan…" : "Simpan perubahan"}
              </AdminButton>
            </>
          )
        }
      >
        {editing && (
          <div className="flex flex-col gap-4">
            <Field label="Nama mapel" hint={editing.name.trim().length < 2 ? <span className="text-danger">Nama mapel minimal 2 karakter</span> : "Nama baru langsung tampil di semua event yang memakai mapel ini."}>
              {(id) => <TextInput id={id} value={editing.name} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />}
            </Field>
            <Field label="Deskripsi (opsional)">
              {(id) => <TextArea id={id} rows={3} maxLength={500} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />}
            </Field>
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        danger
        title={`Hapus ${removing?.name ?? "mapel"} (${removing?.educationLevel.name ?? ""})?`}
        text={
          removing && removing._count.competitionSubjects + removing._count.questions > 0
            ? `Mapel ini sudah dipakai ${removing._count.competitionSubjects} event dan ${removing._count.questions} butir soal, jadi tidak bisa dihapus. Nonaktifkan saja.`
            : "Mapel dihapus permanen. Tindakan tercatat di audit log."
        }
        confirmLabel="Hapus"
        onConfirm={() => {
          if (removing && !busy) void remove(removing);
        }}
      />

      <ConfirmDialog
        open={!!toggle}
        onClose={() => setToggle(null)}
        danger={toggle?.isActive}
        title={toggle?.isActive ? `Nonaktifkan ${toggle.name}?` : `Aktifkan ${toggle?.name ?? "mapel"}?`}
        text={
          toggle?.isActive
            ? `${toggle.name} (${toggle.educationLevel.name}) tidak muncul di katalog event baru. Jadwal di ${toggle._count.competitionSubjects} event yang sudah ada tidak berubah.`
            : "Mapel kembali muncul di katalog event (bila termasuk daftar resmi)."
        }
        confirmLabel={toggle?.isActive ? "Nonaktifkan" : "Aktifkan"}
        onConfirm={() => {
          if (toggle && !busy) void setActive(toggle);
        }}
      />
    </>
  );
}

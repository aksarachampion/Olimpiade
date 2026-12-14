"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, ConfirmDialog, DataTable, Segmented, StatusPill, Toggle, useToast, type Column } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";
import { isCatalogSubject } from "@/lib/subject-catalog";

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
      value: (s) => (official(s) ? "Resmi" : "Di luar katalog"),
      render: (s) => (official(s) ? <StatusPill status="APPROVED" label="Resmi" /> : <StatusPill status="CLOSED" label="Di luar katalog" />),
    },
    { key: "events", header: "Dipakai event", align: "right", sortable: true, value: (s) => s._count.competitionSubjects, className: "tabular" },
    { key: "questions", header: "Butir soal", align: "right", sortable: true, value: (s) => s._count.questions, className: "tabular" },
    {
      key: "active",
      header: "Aktif",
      value: (s) => (s.isActive ? "Ya" : "Tidak"),
      render: (s) => <Toggle checked={s.isActive} onChange={() => setToggle(s)} label={`${s.isActive ? "Nonaktifkan" : "Aktifkan"} ${s.name} ${s.educationLevel.name}`} />,
    },
  ];

  return (
    <>
      <PageHeader title="Mata Pelajaran" subtitle="Mapel per jenjang beserta pemakaiannya di event dan bank soal." showBack={false}>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan mapel" className="grid gap-4 sm:grid-cols-3">
        <AdminStat label="Mapel aktif" value={loaded ? subjects.filter((s) => s.isActive).length : "…"} hint={`dari ${subjects.length} mapel`} icon="book" tone="blue" />
        <AdminStat label="Katalog resmi" value={loaded ? subjects.filter(official).length : "…"} hint="Bisa dipilih di form event" icon="check" tone="green" />
        <AdminStat label="Dipakai di event" value={loaded ? subjects.filter((s) => s._count.competitionSubjects > 0).length : "…"} hint="Mapel dengan jadwal event" icon="calendar" tone="navy" />
      </section>

      <Note>
        Form event hanya menawarkan mapel dari daftar resmi per jenjang (ditetapkan di kode), sehingga mapel baru belum bisa ditambahkan dari sini.
        Mapel &quot;di luar katalog&quot; adalah data lama/contoh yang tidak muncul di form event.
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
                { value: "n", label: "Di luar katalog" },
              ],
              get: (s) => (official(s) ? "y" : "n"),
            },
          ]}
          pageSize={20}
          emptyText={loading ? "Memuat mapel…" : "Belum ada mapel"}
          exportName="mata-pelajaran"
        />
      )}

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

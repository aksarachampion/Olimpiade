"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, ConfirmDialog, DataTable, StatusPill, Toggle, fmtDate, useToast, type Column } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";

/* ---------- Tipe data dari /api/admin/master/levels ---------- */

type Level = {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
  _count: { subjects: number; profiles: number; registrations: number };
};

export function LevelManager() {
  const toast = useToast();
  const [levels, setLevels] = useState<Level[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toggle, setToggle] = useState<Level | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setLevels((await adminFetch<{ levels: Level[] }>("/api/admin/master/levels")).levels);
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

  const setActive = async (l: Level) => {
    setBusy(true);
    try {
      await adminFetch(`/api/admin/master/levels/${l.id}`, "PATCH", { code: l.code, name: l.name, sortOrder: l.sortOrder, isActive: !l.isActive });
      toast(l.isActive ? `${l.name} dinonaktifkan` : `${l.name} diaktifkan`, l.isActive ? "warning" : "success");
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<Level>[] = [
    { key: "order", header: "Urutan", sortable: true, value: (l) => l.sortOrder, className: "tabular w-16" },
    {
      key: "name",
      header: "Jenjang",
      sortable: true,
      value: (l) => l.name,
      render: (l) => (
        <span className="flex flex-col">
          <span className="font-medium">{l.name}</span>
          <span className="font-mono text-xs text-ink-muted">{l.code}</span>
        </span>
      ),
    },
    { key: "subjects", header: "Mapel", align: "right", sortable: true, value: (l) => l._count.subjects, className: "tabular" },
    { key: "profiles", header: "Profil peserta", align: "right", sortable: true, value: (l) => l._count.profiles, className: "tabular" },
    { key: "regs", header: "Pendaftaran", align: "right", sortable: true, value: (l) => l._count.registrations, className: "tabular" },
    { key: "status", header: "Status", value: (l) => (l.isActive ? "Aktif" : "Nonaktif"), render: (l) => <StatusPill status={l.isActive ? "ACTIVE" : "INACTIVE"} /> },
    {
      key: "toggle",
      header: "Aktif",
      value: (l) => (l.isActive ? "Ya" : "Tidak"),
      render: (l) => <Toggle checked={l.isActive} onChange={() => setToggle(l)} label={`${l.isActive ? "Nonaktifkan" : "Aktifkan"} ${l.name}`} />,
    },
    { key: "updated", header: "Diubah", secondary: true, value: (l) => fmtDate(l.updatedAt, true) },
  ];

  return (
    <>
      <PageHeader title="Jenjang Pendidikan" subtitle="Jenjang yang dipakai profil peserta, mapel, dan pendaftaran event." showBack={false}>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan jenjang" className="grid gap-4 sm:grid-cols-3">
        <AdminStat label="Jenjang aktif" value={loaded ? levels.filter((l) => l.isActive).length : "…"} hint={`dari ${levels.length} jenjang`} icon="layers" tone="blue" />
        <AdminStat label="Total mapel" value={loaded ? levels.reduce((s, l) => s + l._count.subjects, 0) : "…"} icon="book" tone="lime" />
        <AdminStat label="Total pendaftaran" value={loaded ? levels.reduce((s, l) => s + l._count.registrations, 0) : "…"} icon="clipboard" tone="navy" />
      </section>

      <Note>
        Kode jenjang (SD, SMP, SMA, UNIVERSITAS) terikat dengan daftar mapel resmi dan form event, sehingga jenjang baru belum bisa ditambahkan dari
        sini. Menonaktifkan jenjang menyembunyikannya dari pilihan baru tanpa menghapus data lama.
      </Note>

      {error ? (
        <Note tone="warning">
          Gagal memuat jenjang: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : (
        <DataTable rows={levels} columns={columns} getKey={(l) => l.id} emptyText={loading ? "Memuat jenjang…" : "Belum ada jenjang"} exportName="jenjang" />
      )}

      <ConfirmDialog
        open={!!toggle}
        onClose={() => setToggle(null)}
        danger={toggle?.isActive}
        title={toggle?.isActive ? `Nonaktifkan ${toggle.name}?` : `Aktifkan ${toggle?.name ?? "jenjang"}?`}
        text={
          toggle?.isActive
            ? `Jenjang dan ${toggle._count.subjects} mapelnya tidak muncul di pilihan baru (katalog event). ${toggle._count.registrations} pendaftaran yang sudah ada tetap tersimpan.`
            : "Jenjang kembali muncul di pilihan."
        }
        confirmLabel={toggle?.isActive ? "Nonaktifkan" : "Aktifkan"}
        onConfirm={() => {
          if (toggle && !busy) void setActive(toggle);
        }}
      />
    </>
  );
}

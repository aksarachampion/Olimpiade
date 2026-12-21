"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AdminButton, AdminStat, ConfirmDialog, DataTable, Field, SidePanel, StatusPill, TextInput, Toggle, fmtDate, useToast, type Column } from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";

/* ---------- Tipe data dari /api/admin/master/levels ---------- */

type Level = {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  eligibleLevelCodes: string[];
  updatedAt: string;
  _count: { subjects: number; profiles: number; registrations: number };
};

/** 4 jenjang dasar: tidak berubah, pesertanya hanya jenjangnya sendiri. */
const BASE_LEVELS = [
  { code: "SD", label: "SD/MI" },
  { code: "SMP", label: "SMP/MTs" },
  { code: "SMA", label: "SMA/MA/SMK" },
  { code: "UNIVERSITAS", label: "Universitas / Mahasiswa" },
] as const;
const isBase = (code: string) => BASE_LEVELS.some((b) => b.code === code);
const baseLabel = (code: string) => BASE_LEVELS.find((b) => b.code === code)?.label ?? code;
const codeFromName = (name: string) => name.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase().slice(0, 20);

type Draft = { id: string | null; name: string; code: string; codeTouched: boolean; eligible: string[]; touched: boolean };

export function LevelManager() {
  const toast = useToast();
  const [levels, setLevels] = useState<Level[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toggle, setToggle] = useState<Level | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Level | null>(null);

  const remove = async (l: Level) => {
    setBusy(true);
    try {
      const res = await adminFetch<{ deletedSubjects: number }>(`/api/admin/master/levels/${l.id}`, "DELETE");
      toast(res.deletedSubjects ? `${l.name} dan ${res.deletedSubjects} mapelnya dihapus` : `${l.name} dihapus`, "warning");
      setRemoving(null);
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };
  const editLevel = (l: Level) => setDraft({ id: l.id, name: l.name, code: l.code, codeTouched: true, eligible: l.eligibleLevelCodes, touched: false });

  const draftErrors = draft
    ? {
        name: draft.name.trim().length < 2 ? "Nama jenjang minimal 2 karakter" : "",
        code: !/^[A-Z0-9_-]{2,20}$/.test(draft.code) ? "Kode 2–20 huruf besar/angka" : isBase(draft.code) && !draft.id ? "Kode ini dipakai jenjang dasar" : "",
        eligible: draft.eligible.length ? "" : "Centang minimal satu jenjang yang boleh ikut",
      }
    : null;

  const saveDraft = async () => {
    if (!draft || !draftErrors) return;
    if (draftErrors.name || draftErrors.code || draftErrors.eligible) { setDraft({ ...draft, touched: true }); return; }
    setBusy(true);
    try {
      const existing = draft.id ? levels.find((l) => l.id === draft.id) : null;
      const body = {
        code: draft.code,
        name: draft.name.trim(),
        sortOrder: existing?.sortOrder ?? Math.max(0, ...levels.map((l) => l.sortOrder)) + 1,
        isActive: existing?.isActive ?? true,
        eligibleLevelCodes: draft.eligible,
      };
      if (draft.id) await adminFetch(`/api/admin/master/levels/${draft.id}`, "PATCH", body);
      else await adminFetch("/api/admin/master/levels", "POST", body);
      toast(draft.id ? `${body.name} diperbarui` : `Jenjang ${body.name} ditambahkan`, "success");
      setDraft(null);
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
      await adminFetch(`/api/admin/master/levels/${l.id}`, "PATCH", { code: l.code, name: l.name, sortOrder: l.sortOrder, isActive: !l.isActive, ...(isBase(l.code) ? {} : { eligibleLevelCodes: l.eligibleLevelCodes }) });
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
    {
      key: "eligible",
      header: "Boleh diikuti",
      value: (l) => (isBase(l.code) ? "Jenjangnya sendiri" : l.eligibleLevelCodes.map(baseLabel).join(", ")),
      render: (l) =>
        isBase(l.code) ? (
          <span className="text-xs text-ink-muted">Jenjang dasar · pesertanya sendiri</span>
        ) : (
          <span className="flex flex-wrap items-center gap-1">
            {l.eligibleLevelCodes.map((c) => <span key={c} className="rounded-full bg-brand-blue-soft px-2 py-0.5 text-xs font-semibold text-brand-blue-deep">{baseLabel(c)}</span>)}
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
    {
      key: "actions",
      header: "Aksi",
      align: "right",
      value: () => "",
      render: (l) =>
        isBase(l.code) ? (
          <span className="text-xs text-ink-muted">Bawaan · tidak bisa dihapus</span>
        ) : (
          <span className="flex justify-end gap-1.5">
            <AdminButton variant="ghost" icon="edit" onClick={() => editLevel(l)}>Edit</AdminButton>
            <AdminButton variant="ghost" icon="trash" disabled={busy} onClick={() => setRemoving(l)}>Hapus</AdminButton>
          </span>
        ),
    },
  ];

  return (
    <>
      <PageHeader title="Jenjang Pendidikan" subtitle="Jenjang yang dipakai profil peserta, mapel, dan pendaftaran event." showBack={false}>
        <AdminButton icon="refresh" onClick={() => void load()} disabled={loading}>
          {loading ? "Memuat…" : "Muat ulang"}
        </AdminButton>
        <AdminButton variant="primary" icon="plus" onClick={() => setDraft({ id: null, name: "", code: "", codeTouched: false, eligible: [], touched: false })}>
          Tambah jenjang
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan jenjang" className="grid gap-4 sm:grid-cols-3">
        <AdminStat label="Jenjang aktif" value={loaded ? levels.filter((l) => l.isActive).length : "…"} hint={`dari ${levels.length} jenjang`} icon="layers" tone="blue" />
        <AdminStat label="Total mapel" value={loaded ? levels.reduce((s, l) => s + l._count.subjects, 0) : "…"} icon="book" tone="lime" />
        <AdminStat label="Total pendaftaran" value={loaded ? levels.reduce((s, l) => s + l._count.registrations, 0) : "…"} icon="clipboard" tone="navy" />
      </section>

      <Note>
        4 jenjang dasar (SD, SMP, SMA, Universitas) tidak berubah: pesertanya hanya mengikuti mapel jenjangnya sendiri. Jenjang tambahan (mis. &quot;Umum&quot;)
        bisa diikuti peserta dari jenjang yang dicentang, di samping mapel jenjangnya sendiri; tambahkan mapelnya di menu Mata Pelajaran lalu jadwalkan di
        Event. Jenjang tambahan bisa diedit &amp; dihapus selama belum dipakai peserta/pendaftaran; 4 jenjang dasar tidak bisa dihapus. Menonaktifkan jenjang
        menyembunyikannya dari pilihan baru tanpa menghapus data lama.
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

      <SidePanel
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? "Ubah jenjang tambahan" : "Tambah jenjang"}
        subtitle="Centang jenjang peserta yang boleh mengikuti mapel jenjang ini."
        footer={
          draft && (
            <>
              <AdminButton onClick={() => setDraft(null)}>Batal</AdminButton>
              <AdminButton variant="primary" icon="check" disabled={busy} onClick={() => void saveDraft()}>{busy ? "Menyimpan…" : "Simpan jenjang"}</AdminButton>
            </>
          )
        }
      >
        {draft && draftErrors && (
          <div className="flex flex-col gap-4">
            <Field label="Nama jenjang" hint={draft.touched && draftErrors.name ? <span className="text-danger">{draftErrors.name}</span> : "Mis. Umum, SMA & Mahasiswa."}>
              {(id) => (
                <TextInput
                  id={id}
                  value={draft.name}
                  maxLength={60}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value, code: draft.codeTouched ? draft.code : codeFromName(e.target.value) })}
                />
              )}
            </Field>
            <Field label="Kode" hint={draft.touched && draftErrors.code ? <span className="text-danger">{draftErrors.code}</span> : "Terisi otomatis dari nama; bisa diubah."}>
              {(id) => (
                <TextInput
                  id={id}
                  value={draft.code}
                  disabled={!!draft.id}
                  maxLength={20}
                  className="font-mono"
                  onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""), codeTouched: true })}
                />
              )}
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">Siapa yang boleh ikut</legend>
              <div className="grid grid-cols-2 gap-2">
                {BASE_LEVELS.map((b) => {
                  const checked = draft.eligible.includes(b.code);
                  return (
                    <label key={b.code} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line-soft px-3 text-sm hover:bg-canvas">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setDraft({ ...draft, eligible: checked ? draft.eligible.filter((c) => c !== b.code) : [...draft.eligible, b.code] })}
                        className="size-4 accent-[var(--color-brand-blue)]"
                      />
                      {b.label}
                    </label>
                  );
                })}
              </div>
              {draft.touched && draftErrors.eligible && <span className="text-xs text-danger">{draftErrors.eligible}</span>}
            </fieldset>
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        danger
        title={`Hapus jenjang ${removing?.name ?? ""}?`}
        text={
          removing && removing._count.profiles + removing._count.registrations > 0
            ? `Jenjang ini sudah dipakai ${removing._count.profiles} profil peserta dan ${removing._count.registrations} pendaftaran, jadi tidak bisa dihapus. Nonaktifkan saja.`
            : removing?._count.subjects
              ? `${removing._count.subjects} mapel di jenjang ini ikut terhapus (hanya bisa bila belum dijadwalkan di event atau berisi soal). Tindakan tercatat di audit log.`
              : "Jenjang dihapus permanen. Tindakan tercatat di audit log."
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

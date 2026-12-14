"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import {
  AdminButton,
  AdminStat,
  ConfirmDialog,
  DataTable,
  Field,
  RowAction,
  Segmented,
  SelectInput,
  SidePanel,
  StatusPill,
  TextArea,
  TextInput,
  Toggle,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Badge, Note } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";

/* ---------- Tipe data dari /api/admin/announcements ---------- */

type Audience = "PUBLIC" | "PARTICIPANTS" | "REGISTERED_IN_COMPETITION";
type Status = "DRAFT" | "PUBLISHED" | "ARCHIVED";
type Announcement = {
  id: string;
  slug: string;
  title: string;
  body: string;
  audience: Audience;
  status: Status;
  publishedAt: string | null;
  pinned: boolean;
  competitionId: string | null;
  educationLevelId: string | null;
  updatedAt: string;
  competition: { id: string; name: string } | null;
  educationLevel: { id: string; name: string } | null;
  createdBy: { name: string };
};
type Option = { id: string; name: string };
type ListResponse = { announcements: Announcement[]; competitions: Option[]; levels: Option[] };

type Tab = "ALL" | Status;
type Draft = {
  id: string | null;
  status: Status | null;
  title: string;
  body: string;
  audience: Audience;
  competitionId: string;
  educationLevelId: string;
  pinned: boolean;
};

const AUDIENCE_LABEL: Record<Audience, string> = {
  PUBLIC: "Publik (semua pengunjung)",
  PARTICIPANTS: "Semua peserta yang login",
  REGISTERED_IN_COMPETITION: "Peserta aktif satu event",
};
const STATUS_LABEL: Partial<Record<Status, string>> = { ARCHIVED: "Ditarik" };

const blank: Draft = { id: null, status: null, title: "", body: "", audience: "PARTICIPANTS", competitionId: "", educationLevelId: "", pinned: false };

const payload = (d: Draft) => ({
  title: d.title.trim(),
  body: d.body.trim(),
  audience: d.audience,
  competitionId: d.competitionId || null,
  educationLevelId: d.educationLevelId || null,
  pinned: d.pinned,
});
const fromRow = (a: Announcement): Draft => ({
  id: a.id,
  status: a.status,
  title: a.title,
  body: a.body,
  audience: a.audience,
  competitionId: a.competitionId ?? "",
  educationLevelId: a.educationLevelId ?? "",
  pinned: a.pinned,
});

function audienceText(a: { audience: Audience; competitionName?: string | null; levelName?: string | null }) {
  const ev = a.competitionName ? ` · ${a.competitionName}` : "";
  const jj = a.levelName ? ` · ${a.levelName}` : "";
  return `${AUDIENCE_LABEL[a.audience]}${ev}${jj}`;
}

export function AnnouncementManager() {
  const toast = useToast();
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("ALL");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [withdraw, setWithdraw] = useState<Announcement | null>(null);
  const [remove, setRemove] = useState<Announcement | null>(null);
  const [publish, setPublish] = useState<Announcement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await adminFetch<ListResponse>("/api/admin/announcements"));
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

  const items = data?.announcements ?? [];
  const competitions = data?.competitions ?? [];
  const levels = data?.levels ?? [];
  const count = (s: Status) => items.filter((a) => a.status === s).length;
  const pinnedCount = items.filter((a) => a.pinned && a.status === "PUBLISHED").length;
  const rows = tab === "ALL" ? items : items.filter((a) => a.status === tab);
  const nameOf = (list: Option[], id: string) => list.find((x) => x.id === id)?.name ?? null;

  const run = async (fn: () => Promise<unknown>, ok: string, tone: "success" | "warning" | "info" = "success") => {
    setBusy(true);
    try {
      await fn();
      toast(ok, tone);
      await load();
      return true;
    } catch (e) {
      toast(errorMessage(e), "danger");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const togglePin = (a: Announcement) =>
    run(
      () => adminFetch(`/api/admin/announcements/${a.id}`, "PATCH", payload({ ...fromRow(a), pinned: !a.pinned })),
      a.pinned ? `"${a.title}" tidak lagi disematkan` : `"${a.title}" disematkan di atas`,
      "info",
    );

  const openNew = () => {
    setDraft(blank);
    setPane("edit");
    setTouched(false);
  };
  const openEdit = (a: Announcement) => {
    setDraft(fromRow(a));
    setPane("edit");
    setTouched(false);
  };

  // Batas mengikuti announcementSchema di server (judul 5–200, isi 10–20.000).
  const errors = draft
    ? {
        title: draft.title.trim().length < 5 ? "Judul 5–200 karakter" : "",
        body: draft.body.trim().length < 10 ? "Isi minimal 10 karakter" : "",
        event: draft.audience === "REGISTERED_IN_COMPETITION" && !draft.competitionId ? "Pilih event untuk audiens peserta event" : "",
      }
    : null;

  const save = async (andPublish: boolean) => {
    if (!draft || !errors) return;
    setTouched(true);
    if (Object.values(errors).some(Boolean)) {
      toast(errors.event || "Periksa kembali isian pengumuman", "danger");
      setPane("edit");
      return;
    }
    const body = { ...payload(draft), publish: andPublish };
    const ok = await run(
      () => (draft.id ? adminFetch(`/api/admin/announcements/${draft.id}`, "PATCH", body) : adminFetch("/api/admin/announcements", "POST", body)),
      andPublish ? `"${body.title}" diterbitkan` : draft.status === "PUBLISHED" ? `Perubahan "${body.title}" disimpan & langsung tayang` : `"${body.title}" disimpan sebagai draf`,
    );
    if (ok) setDraft(null);
  };

  const columns: Column<Announcement>[] = [
    {
      key: "title",
      header: "Judul",
      sortable: true,
      value: (a) => a.title,
      render: (a) => (
        <span className="flex min-w-0 items-start gap-2">
          {a.pinned && <Icon name="flag" size={16} className="mt-0.5 flex-none text-brand-blue" />}
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{a.title}</span>
            <span className="text-xs text-ink-muted">oleh {a.createdBy.name}</span>
          </span>
        </span>
      ),
    },
    {
      key: "aud",
      header: "Audiens",
      value: (a) => audienceText({ audience: a.audience, competitionName: a.competition?.name, levelName: a.educationLevel?.name }),
      render: (a) => <span className="text-ink-muted">{audienceText({ audience: a.audience, competitionName: a.competition?.name, levelName: a.educationLevel?.name })}</span>,
    },
    { key: "status", header: "Status", value: (a) => a.status, render: (a) => <StatusPill status={a.status} label={STATUS_LABEL[a.status]} /> },
    {
      key: "at",
      header: "Terbit",
      sortable: true,
      sortValue: (a) => (a.publishedAt ? Date.parse(a.publishedAt) : 0),
      value: (a) => (a.publishedAt ? fmtDate(a.publishedAt, true) : ""),
      render: (a) => <span className="text-ink-muted">{a.publishedAt ? fmtDate(a.publishedAt, true) : "—"}</span>,
    },
    {
      key: "updated",
      header: "Diubah",
      sortable: true,
      secondary: true,
      sortValue: (a) => Date.parse(a.updatedAt),
      value: (a) => fmtDate(a.updatedAt, true),
      render: (a) => <span className="text-ink-muted">{fmtDate(a.updatedAt, true)}</span>,
    },
  ];

  const rowActions = (a: Announcement) => (
    <>
      <RowAction icon="edit" label={`Ubah ${a.title}`} onClick={() => openEdit(a)} />
      <RowAction icon="flag" label={a.pinned ? "Lepas sematan" : "Sematkan"} onClick={() => void togglePin(a)} />
      {a.status === "PUBLISHED" ? (
        <RowAction icon="eyeOff" tone="danger" label="Tarik pengumuman" onClick={() => setWithdraw(a)} />
      ) : (
        <RowAction icon="send" label="Terbitkan sekarang" onClick={() => setPublish(a)} />
      )}
      {a.status !== "PUBLISHED" && <RowAction icon="trash" tone="danger" label="Hapus" onClick={() => setRemove(a)} />}
    </>
  );

  return (
    <>
      <PageHeader title="Pengumuman" subtitle="Buat, terbitkan, dan tarik pengumuman per audiens, event, dan jenjang." showBack={false}>
        <AdminButton variant="primary" icon="plus" onClick={openNew} disabled={!data}>
          Buat pengumuman
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan pengumuman" className="grid gap-4 sm:grid-cols-3">
        <AdminStat label="Terbit" value={data ? count("PUBLISHED") : "…"} hint={`${pinnedCount} disematkan`} icon="bell" tone="blue" />
        <AdminStat label="Draf" value={data ? count("DRAFT") : "…"} hint="Belum tayang" icon="edit" tone="amber" />
        <AdminStat label="Ditarik" value={data ? count("ARCHIVED") : "…"} hint="Tidak tampil lagi" icon="eyeOff" tone="navy" />
      </section>

      <Segmented
        id="ann-status"
        label="Status pengumuman"
        value={tab}
        onChange={setTab}
        options={[
          { value: "ALL", label: "Semua", count: items.length },
          { value: "PUBLISHED", label: "Terbit", count: count("PUBLISHED") },
          { value: "DRAFT", label: "Draf", count: count("DRAFT") },
          { value: "ARCHIVED", label: "Ditarik", count: count("ARCHIVED") },
        ]}
      />

      {error ? (
        <Note tone="warning">
          Gagal memuat pengumuman: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getKey={(a) => a.id}
          searchText={(a) => `${a.title} ${a.body} ${a.createdBy.name}`}
          searchPlaceholder="Cari judul, isi, penulis…"
          filters={[
            { key: "aud", label: "Audiens", options: (Object.keys(AUDIENCE_LABEL) as Audience[]).map((k) => ({ value: k, label: AUDIENCE_LABEL[k] })), get: (a) => a.audience },
            { key: "evt", label: "Event", options: competitions.map((e) => ({ value: e.id, label: e.name })), get: (a) => a.competitionId ?? "" },
          ]}
          emptyText={loading ? "Memuat pengumuman…" : "Belum ada pengumuman"}
          onRowClick={openEdit}
          rowActions={rowActions}
          exportName="pengumuman-aksara-champion"
        />
      )}

      <p className="text-xs text-ink-muted">
        Menerbitkan pengumuman untuk audiens peserta juga mengirim notifikasi in-app. Isi ditampilkan sebagai teks biasa (tanpa HTML).
      </p>

      {/* Editor */}
      <SidePanel
        open={draft !== null}
        onClose={() => setDraft(null)}
        wide
        title={draft?.id ? "Ubah pengumuman" : "Pengumuman baru"}
        subtitle={
          draft
            ? audienceText({ audience: draft.audience, competitionName: nameOf(competitions, draft.competitionId), levelName: nameOf(levels, draft.educationLevelId) })
            : undefined
        }
        footer={
          draft && (
            <>
              <AdminButton onClick={() => setDraft(null)}>Batal</AdminButton>
              <AdminButton icon="check" disabled={busy} onClick={() => void save(false)}>
                {draft.status === "PUBLISHED" ? "Simpan perubahan" : "Simpan draf"}
              </AdminButton>
              {draft.status !== "PUBLISHED" && (
                <AdminButton variant="primary" icon="send" disabled={busy} onClick={() => void save(true)}>
                  Simpan & terbitkan
                </AdminButton>
              )}
            </>
          )
        }
      >
        {draft && errors && (
          <div className="flex flex-col gap-5">
            {draft.status === "PUBLISHED" && <Note tone="warning">Pengumuman ini sudah terbit — perubahan langsung terlihat oleh audiens.</Note>}
            <Segmented
              id="ann-pane"
              label="Mode editor"
              value={pane}
              onChange={setPane}
              options={[
                { value: "edit", label: "Tulis" },
                { value: "preview", label: "Pratinjau" },
              ]}
            />
            {pane === "edit" ? (
              <div className="flex flex-col gap-4">
                <Field label="Judul" hint={touched && errors.title ? <span className="text-danger">{errors.title}</span> : `${draft.title.length}/200`}>
                  {(id) => <TextInput id={id} value={draft.title} maxLength={200} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="mis. Jadwal ujian 27–29 Desember 2026" />}
                </Field>
                <Field label="Isi" hint={touched && errors.body ? <span className="text-danger">{errors.body}</span> : "Teks biasa; baris baru dipertahankan."}>
                  {(id) => <TextArea id={id} rows={8} value={draft.body} maxLength={20000} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder="Tulis isi pengumuman…" />}
                </Field>
                <Field label="Audiens">
                  {(id) => (
                    <SelectInput
                      id={id}
                      value={draft.audience}
                      onChange={(e) => setDraft({ ...draft, audience: e.target.value as Audience })}
                      options={(Object.keys(AUDIENCE_LABEL) as Audience[]).map((k) => ({ value: k, label: AUDIENCE_LABEL[k] }))}
                    />
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={draft.audience === "REGISTERED_IN_COMPETITION" ? "Event (wajib)" : "Event terkait (opsional)"}
                    hint={touched && errors.event ? <span className="text-danger">{errors.event}</span> : draft.audience === "REGISTERED_IN_COMPETITION" ? "Hanya peserta aktif event ini yang melihat." : undefined}
                  >
                    {(id) => (
                      <SelectInput
                        id={id}
                        value={draft.competitionId}
                        onChange={(e) => setDraft({ ...draft, competitionId: e.target.value })}
                        options={[{ value: "", label: "— Tidak ada —" }, ...competitions.map((e) => ({ value: e.id, label: e.name }))]}
                      />
                    )}
                  </Field>
                  <Field label="Jenjang target" hint="Kosong = semua jenjang">
                    {(id) => (
                      <SelectInput
                        id={id}
                        value={draft.educationLevelId}
                        onChange={(e) => setDraft({ ...draft, educationLevelId: e.target.value })}
                        options={[{ value: "", label: "Semua jenjang" }, ...levels.map((l) => ({ value: l.id, label: l.name }))]}
                      />
                    )}
                  </Field>
                </div>
                <div className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3">
                  <span className="flex flex-col">
                    <span className="text-sm font-medium">Sematkan di atas</span>
                    <span className="text-xs text-ink-muted">Tampil paling atas di daftar pengumuman</span>
                  </span>
                  <Toggle checked={draft.pinned} onChange={(v) => setDraft({ ...draft, pinned: v })} label="Sematkan pengumuman" />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <Note>Pratinjau tampilan untuk peserta.</Note>
                <article className="flex flex-col gap-3 rounded-[24px] border border-line-soft p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    {draft.pinned && (
                      <Badge tone="lime">
                        <Icon name="flag" size={12} /> Disematkan
                      </Badge>
                    )}
                    {draft.competitionId && <Badge tone="gray">{nameOf(competitions, draft.competitionId)}</Badge>}
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight">{draft.title || "Judul pengumuman"}</h3>
                  <div className="flex flex-col gap-3 text-sm leading-relaxed whitespace-pre-line text-ink">
                    {draft.body || <span className="text-ink-muted">Isi pengumuman akan tampil di sini.</span>}
                  </div>
                </article>
              </div>
            )}
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={publish !== null}
        onClose={() => setPublish(null)}
        title="Terbitkan pengumuman?"
        text={
          publish
            ? `"${publish.title}" akan tayang untuk ${AUDIENCE_LABEL[publish.audience].toLowerCase()}${publish.audience !== "PUBLIC" ? " dan peserta terkait menerima notifikasi" : ""}.`
            : undefined
        }
        confirmLabel="Terbitkan"
        onConfirm={() => {
          if (publish) void run(() => adminFetch(`/api/admin/announcements/${publish.id}`, "POST", { action: "publish" }), `"${publish.title}" diterbitkan`);
        }}
      />
      <ConfirmDialog
        open={withdraw !== null}
        onClose={() => setWithdraw(null)}
        title="Tarik pengumuman?"
        text={withdraw ? `"${withdraw.title}" tidak akan tampil lagi untuk peserta. Aksi tercatat di audit log.` : undefined}
        confirmLabel="Tarik"
        danger
        onConfirm={() => {
          if (withdraw) void run(() => adminFetch(`/api/admin/announcements/${withdraw.id}`, "POST", { action: "archive" }), `"${withdraw.title}" ditarik`, "warning");
        }}
      />
      <ConfirmDialog
        open={remove !== null}
        onClose={() => setRemove(null)}
        title="Hapus pengumuman?"
        text={remove ? `"${remove.title}" dihapus dari daftar admin (jejaknya tetap di audit log).` : undefined}
        confirmLabel="Hapus"
        danger
        onConfirm={() => {
          if (remove) void run(() => adminFetch(`/api/admin/announcements/${remove.id}`, "DELETE"), `"${remove.title}" dihapus`, "warning");
        }}
      />
    </>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import {
  AdminButton,
  AdminStat,
  ConfirmDialog,
  DataTable,
  Field,
  Segmented,
  SelectInput,
  SidePanel,
  TextArea,
  TextInput,
  fmtDate,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { Badge, Card, Note, ProgressBar, cx } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { readJson } from "@/lib/read-json";

/* ---------- Tipe data dari /api/admin/notifications ---------- */

type Option = { id: string; name: string };
type Broadcast = {
  key: string;
  title: string;
  body: string;
  linkUrl: string | null;
  sentAt: string;
  recipients: number;
  read: number;
  audienceLabel: string | null;
  sentBy: string | null;
};
type ListResponse = { broadcasts: Broadcast[]; competitions: Option[]; levels: Option[]; emailAvailable: boolean };
type AudienceResponse = { count: number; label: string };
type SendResponse = { recipients: number; audienceLabel: string };

type Tab = "compose" | "history";
type RegType = "" | "FREE" | "VIP";
type RegStatus = "" | "ACTIVE" | "AWAITING_PAYMENT" | "PENDING_REVIEW" | "DRAFT" | "REJECTED" | "CANCELLED";

type Composer = {
  competitionId: string;
  registrationType: RegType;
  registrationStatus: RegStatus;
  educationLevelId: string;
  title: string;
  body: string;
  linkUrl: string;
};

const blank: Composer = { competitionId: "", registrationType: "", registrationStatus: "", educationLevelId: "", title: "", body: "", linkUrl: "" };

const TYPE_OPTIONS: { value: RegType; label: string }[] = [
  { value: "", label: "VIP & Gratis" },
  { value: "VIP", label: "VIP" },
  { value: "FREE", label: "Gratis" },
];
const STATUS_OPTIONS: { value: RegStatus; label: string }[] = [
  { value: "", label: "Semua status" },
  { value: "ACTIVE", label: "Aktif" },
  { value: "AWAITING_PAYMENT", label: "Menunggu bayar" },
  { value: "PENDING_REVIEW", label: "Menunggu tinjauan" },
  { value: "DRAFT", label: "Draf (belum selesai)" },
  { value: "REJECTED", label: "Ditolak" },
  { value: "CANCELLED", label: "Dibatalkan" },
];

/** Batas mengikuti broadcastSchema di server. */
function validate(c: Composer) {
  const link = c.linkUrl.trim();
  return {
    title: c.title.trim().length < 3 ? "Judul minimal 3 karakter" : "",
    body: c.body.trim().length < 5 ? "Isi minimal 5 karakter" : "",
    linkUrl: link && (!/^\/(?![/\\])/.test(link) || /[\\\s]/.test(link)) ? 'Tautan harus path internal yang diawali "/", mis. /kompetisi' : "",
  };
}

const audienceQuery = (c: Composer) => {
  const p = new URLSearchParams();
  if (c.competitionId) p.set("competitionId", c.competitionId);
  if (c.registrationType) p.set("registrationType", c.registrationType);
  if (c.registrationStatus) p.set("registrationStatus", c.registrationStatus);
  if (c.educationLevelId) p.set("educationLevelId", c.educationLevelId);
  return p.toString();
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const data = await readJson<T>(res);
  if (!res.ok || data.error) throw new Error(data.error?.message || `Permintaan gagal (HTTP ${res.status}).`);
  return data;
}
const errText = (e: unknown) => (e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export function NotificationManager() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("compose");
  const [data, setData] = useState<ListResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [c, setC] = useState<Composer>(blank);
  const [touched, setTouched] = useState(false);
  const [audience, setAudience] = useState<{ q: string; count: number | null; label: string; error: string }>({ q: "", count: null, label: "", error: "" });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<Broadcast | null>(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      setData(await api<ListResponse>("/api/admin/notifications"));
    } catch (e) {
      setLoadError(errText(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data dari server saat halaman dibuka
    void load();
  }, [load]);

  // Pratinjau jumlah penerima (debounce ringan setiap filter berubah).
  const q = audienceQuery(c);
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<AudienceResponse>(`/api/admin/notifications/audience?${q}`, { signal: ctrl.signal })
        .then((r) => setAudience({ q, count: r.count, label: r.label, error: "" }))
        .catch((e) => {
          if (!ctrl.signal.aborted) setAudience({ q, count: null, label: "", error: errText(e) });
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const countReady = audience.q === q && audience.count !== null;
  const recipients = countReady ? (audience.count ?? 0) : null;
  const errors = validate(c);
  const competitions = data?.competitions ?? [];
  const levels = data?.levels ?? [];
  const history = data?.broadcasts ?? [];
  const totalRecipients = history.reduce((s, b) => s + b.recipients, 0);
  const totalRead = history.reduce((s, b) => s + b.read, 0);
  const byRegistration = Boolean(c.competitionId || c.registrationType || c.registrationStatus);

  const trySend = () => {
    setTouched(true);
    const first = Object.values(errors).find(Boolean);
    if (first) return toast(first, "danger");
    if (!countReady) return toast("Tunggu hitungan penerima selesai", "warning");
    if (!recipients) return toast("Tidak ada penerima yang sesuai filter", "warning");
    setConfirm(true);
  };

  const send = async () => {
    setBusy(true);
    try {
      const r = await api<SendResponse>("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: c.title.trim(),
          body: c.body.trim(),
          linkUrl: c.linkUrl.trim() || undefined,
          competitionId: c.competitionId || undefined,
          registrationType: c.registrationType || undefined,
          registrationStatus: c.registrationStatus || undefined,
          educationLevelId: c.educationLevelId || undefined,
          expectedCount: recipients ?? undefined,
        }),
      });
      toast(`Notifikasi in-app terkirim ke ${r.recipients.toLocaleString("id-ID")} peserta`, "success");
      setC(blank);
      setTouched(false);
      setTab("history");
      await load();
    } catch (e) {
      toast(errText(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<Broadcast>[] = [
    {
      key: "title",
      header: "Broadcast",
      sortable: true,
      value: (b) => b.title,
      render: (b) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{b.title}</span>
          <span className="line-clamp-1 text-xs text-ink-muted">{b.body}</span>
        </span>
      ),
    },
    {
      key: "aud",
      header: "Audiens",
      value: (b) => b.audienceLabel ?? "",
      render: (b) => <span className="text-ink-muted">{b.audienceLabel ?? "—"}</span>,
    },
    {
      key: "rcp",
      header: "Penerima",
      align: "right",
      sortable: true,
      value: (b) => b.recipients,
      render: (b) => <span className="tabular">{b.recipients.toLocaleString("id-ID")}</span>,
    },
    {
      key: "read",
      header: "Dibaca",
      sortable: true,
      value: (b) => b.read,
      sortValue: (b) => pct(b.read, b.recipients),
      render: (b) => (
        <span className="flex min-w-[130px] flex-col gap-1">
          <span className="tabular text-xs">
            {b.read.toLocaleString("id-ID")} · {pct(b.read, b.recipients).toLocaleString("id-ID")}%
          </span>
          <ProgressBar value={b.read} max={b.recipients || 1} label={`Dibaca: ${b.title}`} />
        </span>
      ),
    },
    {
      key: "at",
      header: "Dikirim",
      sortable: true,
      sortValue: (b) => Date.parse(b.sentAt),
      value: (b) => fmtDate(b.sentAt, true),
      render: (b) => <span className="text-ink-muted">{fmtDate(b.sentAt, true)}</span>,
    },
    {
      key: "by",
      header: "Oleh",
      secondary: true,
      value: (b) => b.sentBy ?? "",
      render: (b) => <span className="text-ink-muted">{b.sentBy ?? "—"}</span>,
    },
  ];

  const set = <K extends keyof Composer>(k: K, v: Composer[K]) => setC((s) => ({ ...s, [k]: v }));

  return (
    <>
      <PageHeader title="Notifikasi" subtitle="Kirim notifikasi in-app ke peserta sesuai filter, lalu pantau berapa yang sudah dibaca." showBack={false}>
        <AdminButton variant="primary" icon="send" onClick={() => setTab("compose")}>
          Broadcast baru
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan notifikasi" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Broadcast terkirim" value={data ? history.length : "…"} hint="Dari halaman ini" icon="send" tone="blue" />
        <AdminStat label="Total penerima" value={data ? totalRecipients.toLocaleString("id-ID") : "…"} hint="Notifikasi in-app dibuat" icon="bell" tone="lime" />
        <AdminStat
          label="Tingkat dibaca"
          value={data ? `${pct(totalRead, totalRecipients).toLocaleString("id-ID")}%` : "…"}
          hint={`${totalRead.toLocaleString("id-ID")} sudah dibuka`}
          icon="eye"
          tone="green"
        />
        <AdminStat label="Email" value="Belum tersedia" hint="Penyedia email belum disambungkan" icon="mail" tone="amber" />
      </section>

      <Segmented
        id="notif-tab"
        label="Bagian notifikasi"
        value={tab}
        onChange={setTab}
        options={[
          { value: "compose", label: "Kirim broadcast" },
          { value: "history", label: "Riwayat", count: history.length },
        ]}
      />

      {loadError && (
        <Note tone="warning">
          Gagal memuat data notifikasi: {loadError}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      )}

      {tab === "compose" && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <Card className="flex flex-col gap-5">
            <h2 className="text-lg font-semibold tracking-tight">Formulir broadcast</h2>

            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-[13px] font-medium">Audiens</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Event">
                  {(id) => (
                    <SelectInput
                      id={id}
                      value={c.competitionId}
                      onChange={(e) => set("competitionId", e.target.value)}
                      options={[{ value: "", label: "Semua event / semua peserta" }, ...competitions.map((e) => ({ value: e.id, label: e.name }))]}
                    />
                  )}
                </Field>
                <Field label="Jalur pendaftaran">
                  {(id) => <SelectInput id={id} value={c.registrationType} onChange={(e) => set("registrationType", e.target.value as RegType)} options={TYPE_OPTIONS} />}
                </Field>
                <Field label="Status pendaftaran">
                  {(id) => <SelectInput id={id} value={c.registrationStatus} onChange={(e) => set("registrationStatus", e.target.value as RegStatus)} options={STATUS_OPTIONS} />}
                </Field>
                <Field label="Jenjang">
                  {(id) => (
                    <SelectInput
                      id={id}
                      value={c.educationLevelId}
                      onChange={(e) => set("educationLevelId", e.target.value)}
                      options={[{ value: "", label: "Semua jenjang" }, ...levels.map((l) => ({ value: l.id, label: l.name }))]}
                    />
                  )}
                </Field>
              </div>
              <span className="text-xs leading-relaxed text-ink-muted">
                {byRegistration
                  ? "Penerima: peserta yang punya pendaftaran sesuai event/jalur/status di atas; jenjang mengikuti jenjang saat mendaftar."
                  : "Tanpa filter pendaftaran, penerima adalah semua akun peserta aktif (jenjang mengikuti profil)."}{" "}
                Akun yang dinonaktifkan atau ditangguhkan tidak menerima.
              </span>
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">Kanal</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3">
                  <span className="flex items-center gap-3">
                    <Icon name="bell" size={18} className="text-ink-muted" />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">In-app</span>
                      <span className="text-xs text-ink-muted">Muncul di lonceng & halaman Notifikasi peserta</span>
                    </span>
                  </span>
                  <Badge tone="green">Aktif</Badge>
                </div>
                <div className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3 opacity-70">
                  <span className="flex items-center gap-3">
                    <Icon name="mail" size={18} className="text-ink-muted" />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">Email</span>
                      <span className="text-xs text-ink-muted">Penyedia email belum disambungkan</span>
                    </span>
                  </span>
                  <Badge tone="gray">Belum tersedia</Badge>
                </div>
              </div>
            </fieldset>

            <Field label="Judul" hint={touched && errors.title ? <span className="text-danger">{errors.title}</span> : `${c.title.trim().length}/150`}>
              {(id) => <TextInput id={id} value={c.title} maxLength={150} onChange={(e) => set("title", e.target.value)} placeholder="mis. Jadwal tryout daring sudah tersedia" />}
            </Field>
            <Field label="Isi pesan" hint={touched && errors.body ? <span className="text-danger">{errors.body}</span> : `${c.body.trim().length}/2.000 · teks biasa, tanpa HTML`}>
              {(id) => <TextArea id={id} rows={5} maxLength={2000} value={c.body} onChange={(e) => set("body", e.target.value)} placeholder="Tulis pesan singkat untuk peserta…" />}
            </Field>
            <Field
              label="Tautan (opsional)"
              hint={errors.linkUrl ? <span className="text-danger">{errors.linkUrl}</span> : "Path internal, mis. /kompetisi atau /pengumuman. Kosong = halaman Notifikasi."}
            >
              {(id) => <TextInput id={id} value={c.linkUrl} maxLength={300} onChange={(e) => set("linkUrl", e.target.value)} placeholder="/kompetisi" />}
            </Field>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line-soft pt-4">
              <AdminButton
                onClick={() => {
                  setC(blank);
                  setTouched(false);
                }}
              >
                Reset
              </AdminButton>
              <AdminButton variant="primary" icon="send" disabled={busy} onClick={trySend}>
                {busy ? "Mengirim…" : "Kirim broadcast"}
              </AdminButton>
            </div>
          </Card>

          <div className="flex flex-col gap-6 xl:sticky xl:top-24">
            <Card className="flex flex-col gap-2">
              <span className="text-[13px] text-ink-muted">Jumlah penerima</span>
              <span className="tabular text-4xl font-semibold tracking-tight" aria-live="polite">
                {audience.error ? "—" : recipients === null ? "…" : recipients.toLocaleString("id-ID")}
              </span>
              <span className="text-sm text-ink-muted">{audience.error ? <span className="text-danger">{audience.error}</span> : audience.label || "Menghitung…"}</span>
              {countReady && recipients === 0 && <Note tone="warning">Tidak ada peserta yang sesuai filter ini.</Note>}
            </Card>

            <Card className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold tracking-tight">Pratinjau in-app</h2>
              <div className="flex gap-3 rounded-2xl border border-line-soft bg-canvas/60 p-3">
                <span className="mt-1.5 size-2 flex-none rounded-full bg-brand-blue" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[13px] font-bold break-words">{c.title.trim() || "Judul notifikasi"}</span>
                  <span className="text-xs break-words whitespace-pre-line text-ink-muted">{c.body.trim() || "Isi pesan akan tampil di sini."}</span>
                  <span className="text-[11px] text-ink-muted">Baru saja · membuka {c.linkUrl.trim() || "/notifikasi"}</span>
                </span>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "history" && (
        <DataTable
          rows={history}
          columns={columns}
          getKey={(b) => b.key}
          searchText={(b) => `${b.title} ${b.body} ${b.audienceLabel ?? ""} ${b.sentBy ?? ""}`}
          searchPlaceholder="Cari judul, isi, audiens…"
          emptyText={data ? "Belum ada broadcast" : "Memuat riwayat…"}
          onRowClick={setDetail}
          exportName="riwayat-broadcast-notifikasi"
        />
      )}

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Kirim broadcast sekarang?"
        text={
          <>
            Notifikasi in-app <strong>&ldquo;{c.title.trim()}&rdquo;</strong> akan dikirim ke{" "}
            <strong>{(recipients ?? 0).toLocaleString("id-ID")} peserta</strong> ({audience.label}). Notifikasi yang sudah terkirim tidak bisa ditarik.
          </>
        }
        confirmLabel="Ya, kirim"
        onConfirm={() => void send()}
      />

      <SidePanel open={detail !== null} onClose={() => setDetail(null)} title={detail?.title ?? ""} subtitle={detail ? `Dikirim ${fmtDate(detail.sentAt, true)}${detail.sentBy ? ` oleh ${detail.sentBy}` : ""}` : undefined}>
        {detail && (
          <div className="flex flex-col gap-4 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-canvas p-3">
                <span className="block text-xs text-ink-muted">Penerima</span>
                <span className="tabular font-semibold">{detail.recipients.toLocaleString("id-ID")}</span>
              </div>
              <div className="rounded-2xl bg-canvas p-3">
                <span className="block text-xs text-ink-muted">Dibaca</span>
                <span className="tabular font-semibold">
                  {detail.read.toLocaleString("id-ID")} ({pct(detail.read, detail.recipients).toLocaleString("id-ID")}%)
                </span>
              </div>
            </div>
            <dl className="flex flex-col gap-3">
              <div>
                <dt className="text-xs text-ink-muted">Audiens</dt>
                <dd>{detail.audienceLabel ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Tautan</dt>
                <dd className="font-mono text-xs">{detail.linkUrl ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Kanal</dt>
                <dd>In-app</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Isi pesan</dt>
                <dd className={cx("rounded-2xl bg-canvas p-3 leading-relaxed break-words whitespace-pre-line")}>{detail.body}</dd>
              </div>
            </dl>
          </div>
        )}
      </SidePanel>
    </>
  );
}

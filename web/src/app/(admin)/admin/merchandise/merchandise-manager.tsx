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
  rupiah,
  useToast,
  type Column,
} from "@/components/admin/kit";
import { adminFetch, errorMessage } from "@/components/admin/admin-api";
import { Note } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";

/* ---------- Tipe data dari /api/admin/merchandise ---------- */

type Status = "DRAFT" | "ACTIVE" | "INACTIVE";
type Product = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  displayPrice: string;
  imageFileKeys: unknown;
  checkoutUrl: string;
  isFeaturedUpsell: boolean;
  status: Status;
  clickCount: string;
  sortOrder: number;
  updatedAt: string;
};
type Tab = "ALL" | Status;
type Draft = {
  id: string | null;
  name: string;
  description: string;
  displayPrice: string;
  checkoutUrl: string;
  isFeaturedUpsell: boolean;
  status: Status;
  sortOrder: string;
  images: string[];
};

const STATUS_LABEL: Record<Status, string> = { DRAFT: "Draf", ACTIVE: "Tayang", INACTIVE: "Disembunyikan" };
const STATUS_PILL: Record<Status, string> = { DRAFT: "DRAFT", ACTIVE: "ACTIVE", INACTIVE: "INACTIVE" };
const CHECKOUT_DOMAIN = "orderonline.id";

const keysOf = (p: { imageFileKeys: unknown }) =>
  Array.isArray(p.imageFileKeys) ? p.imageFileKeys.filter((k): k is string => typeof k === "string" && k.length > 0) : [];
/** URL pratinjau: kunci Blob dilayani route admin; URL https / path publik dipakai apa adanya. */
const imageSrc = (key: string) => (key.startsWith("https://") || key.startsWith("/") ? key : `/api/admin/merchandise/images?key=${encodeURIComponent(key)}`);

/** Sama dengan validasi server (productSchema): HTTPS + domain Orderonline.id. */
function isAllowedCheckoutUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === CHECKOUT_DOMAIN || url.hostname.endsWith(`.${CHECKOUT_DOMAIN}`));
  } catch {
    return false;
  }
}

const emptyDraft: Draft = {
  id: null,
  name: "",
  description: "",
  displayPrice: "",
  checkoutUrl: "https://",
  isFeaturedUpsell: false,
  status: "DRAFT",
  sortOrder: "0",
  images: [],
};
const toDraft = (p: Product): Draft => ({
  id: p.id,
  name: p.name,
  description: p.description ?? "",
  displayPrice: p.displayPrice,
  checkoutUrl: p.checkoutUrl,
  isFeaturedUpsell: p.isFeaturedUpsell,
  status: p.status,
  sortOrder: String(p.sortOrder),
  images: keysOf(p),
});
const toPayload = (d: Draft) => ({
  name: d.name.trim(),
  description: d.description.trim() || undefined,
  displayPrice: d.displayPrice,
  checkoutUrl: d.checkoutUrl.trim(),
  isFeaturedUpsell: d.isFeaturedUpsell,
  status: d.status,
  sortOrder: Number(d.sortOrder) || 0,
  imageFileKeys: d.images,
});

function Thumb({ p }: { p: Product }) {
  const key = keysOf(p)[0];
  return (
    <span className="flex size-12 flex-none items-center justify-center overflow-hidden rounded-2xl bg-canvas text-ink-muted">
      {key ? (
        // eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route admin
        <img src={imageSrc(key)} alt="" className="size-full object-cover" />
      ) : (
        <Icon name="bag" size={20} />
      )}
    </span>
  );
}

export function MerchandiseManager() {
  const toast = useToast();
  const [items, setItems] = useState<Product[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("ALL");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<Product | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems((await adminFetch<{ products: Product[] }>("/api/admin/merchandise")).products);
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

  const count = (s: Status) => items.filter((p) => p.status === s).length;
  const clicks = items.reduce((s, p) => s + Number(p.clickCount), 0);
  const upsell = items.filter((p) => p.status === "ACTIVE" && p.isFeaturedUpsell).length;
  const rows = tab === "ALL" ? items : items.filter((p) => p.status === tab);

  const saveDraft = async (d: Draft, ok: string) => {
    setBusy(true);
    try {
      const body = toPayload(d);
      if (d.id) await adminFetch(`/api/admin/merchandise/${d.id}`, "PATCH", body);
      else await adminFetch("/api/admin/merchandise", "POST", body);
      toast(ok, "success");
      await load();
      return true;
    } catch (e) {
      toast(errorMessage(e), "danger");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const removeProduct = async (p: Product) => {
    setBusy(true);
    try {
      await adminFetch(`/api/admin/merchandise/${p.id}`, "DELETE");
      toast(`"${p.name}" dihapus dari katalog`, "success");
      setDraft((d) => (d?.id === p.id ? null : d));
      await load();
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setBusy(false);
    }
  };

  const quickUpdate = (p: Product, change: Partial<Draft>, ok: string) => void saveDraft({ ...toDraft(p), ...change }, ok);

  const onFile = async (file: File | undefined) => {
    if (!file || !draft) return;
    setUploading(true);
    try {
      const form = new FormData();
      // Sampul katalog berasio 1:1 — foto dipotong otomatis ke persegi (tengah) sebelum diunggah.
      form.set("file", await cropToSquare(file));
      const res = await fetch("/api/admin/merchandise/images", { method: "POST", body: form });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? "Foto gagal diunggah.");
      setDraft((d) => (d ? { ...d, images: [...d.images, body.key as string] } : d));
      toast("Foto diunggah — simpan produk untuk menerapkan.", "info");
    } catch (e) {
      toast(errorMessage(e), "danger");
    } finally {
      setUploading(false);
    }
  };

  const errors = draft
    ? {
        name: draft.name.trim().length < 3 ? "Nama 3–150 karakter" : "",
        price: !/^\d+$/.test(draft.displayPrice.trim()) ? "Harga tampilan wajib angka ≥ 0" : "",
        url: !isAllowedCheckoutUrl(draft.checkoutUrl.trim()) ? `URL harus HTTPS dari ${CHECKOUT_DOMAIN}` : "",
      }
    : null;

  const submit = async () => {
    if (!draft || !errors) return;
    setTouched(true);
    if (Object.values(errors).some(Boolean)) {
      toast("Periksa kembali isian produk", "danger");
      return;
    }
    if (await saveDraft(draft, draft.id ? `"${draft.name.trim()}" diperbarui` : `"${draft.name.trim()}" ditambahkan`)) setDraft(null);
  };

  const columns: Column<Product>[] = [
    {
      key: "name",
      header: "Produk",
      sortable: true,
      value: (p) => p.name,
      render: (p) => (
        <span className="flex min-w-0 items-center gap-3">
          <Thumb p={p} />
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{p.name}</span>
            <span className="truncate text-xs text-ink-muted">{p.checkoutUrl}</span>
          </span>
        </span>
      ),
    },
    { key: "price", header: "Harga tampilan", align: "right", sortable: true, sortValue: (p) => Number(p.displayPrice), value: (p) => rupiah(Number(p.displayPrice)), className: "tabular" },
    { key: "status", header: "Status", value: (p) => STATUS_LABEL[p.status], render: (p) => <StatusPill status={STATUS_PILL[p.status]} label={STATUS_LABEL[p.status]} /> },
    {
      key: "upsell",
      header: "Tawaran setelah sertifikat",
      value: (p) => (p.isFeaturedUpsell ? "Ya" : "Tidak"),
      render: (p) => (
        <Toggle
          checked={p.isFeaturedUpsell}
          onChange={(v) => quickUpdate(p, { isFeaturedUpsell: v }, v ? `"${p.name}" ditampilkan sebagai tawaran` : `"${p.name}" dihapus dari tawaran`)}
          label={`Tawaran setelah sertifikat: ${p.name}`}
        />
      ),
    },
    { key: "clicks", header: "Klik beli", align: "right", sortable: true, sortValue: (p) => Number(p.clickCount), value: (p) => Number(p.clickCount), className: "tabular" },
    { key: "order", header: "Urutan", align: "right", sortable: true, secondary: true, value: (p) => p.sortOrder, className: "tabular" },
    { key: "updated", header: "Diubah", secondary: true, sortable: true, sortValue: (p) => Date.parse(p.updatedAt), value: (p) => fmtDate(p.updatedAt, true) },
  ];

  return (
    <>
      <PageHeader title="Merchandise" subtitle="Katalog produk dan tautan checkout Orderonline.id. Pembayaran & pesanan terjadi di Orderonline.id." showBack={false}>
        <AdminButton
          variant="primary"
          icon="plus"
          onClick={() => {
            setDraft(emptyDraft);
            setTouched(false);
          }}
        >
          Tambah produk
        </AdminButton>
      </PageHeader>

      <section aria-label="Ringkasan merchandise" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Tayang di katalog" value={loaded ? count("ACTIVE") : "…"} hint={`${upsell} sebagai tawaran`} icon="bag" tone="blue" />
        <AdminStat label="Draf" value={loaded ? count("DRAFT") : "…"} hint="Belum tampil ke peserta" icon="edit" tone="amber" />
        <AdminStat label="Disembunyikan" value={loaded ? count("INACTIVE") : "…"} icon="eyeOff" tone="navy" />
        <AdminStat label="Total klik beli" value={loaded ? clicks.toLocaleString("id-ID") : "…"} hint="Sejak produk dibuat" icon="arrowUpRight" tone="green" />
      </section>

      <Segmented
        id="merch-status"
        label="Status produk"
        value={tab}
        onChange={setTab}
        options={[
          { value: "ALL", label: "Semua", count: items.length },
          { value: "ACTIVE", label: "Tayang", count: count("ACTIVE") },
          { value: "DRAFT", label: "Draf", count: count("DRAFT") },
          { value: "INACTIVE", label: "Disembunyikan", count: count("INACTIVE") },
        ]}
      />

      {error ? (
        <Note tone="warning">
          Gagal memuat merchandise: {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </Note>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getKey={(p) => p.id}
          searchText={(p) => `${p.name} ${p.description ?? ""} ${p.checkoutUrl}`}
          searchPlaceholder="Cari nama produk atau tautan…"
          emptyText={loading ? "Memuat produk…" : "Belum ada produk merchandise"}
          onRowClick={(p) => {
            setDraft(toDraft(p));
            setTouched(false);
          }}
          rowActions={(p) => (
            <>
              <RowAction
                icon="edit"
                label={`Ubah ${p.name}`}
                onClick={() => {
                  setDraft(toDraft(p));
                  setTouched(false);
                }}
              />
              {p.status === "ACTIVE" ? (
                <RowAction icon="eyeOff" label={`Sembunyikan ${p.name}`} tone="danger" onClick={() => quickUpdate(p, { status: "INACTIVE" }, `"${p.name}" disembunyikan dari katalog`)} />
              ) : (
                <RowAction icon="send" label={`Tayangkan ${p.name}`} onClick={() => quickUpdate(p, { status: "ACTIVE" }, `"${p.name}" tayang di katalog peserta`)} />
              )}
              <RowAction icon="arrowUpRight" label={`Buka tautan checkout ${p.name}`} onClick={() => window.open(p.checkoutUrl, "_blank", "noopener,noreferrer")} />
              <RowAction icon="trash" label={`Hapus ${p.name}`} tone="danger" onClick={() => setToDelete(p)} />
            </>
          )}
          exportName="merchandise"
        />
      )}

      <SidePanel
        open={draft !== null}
        onClose={() => setDraft(null)}
        wide
        title={draft?.id ? "Ubah produk" : "Produk baru"}
        subtitle="Perubahan tercatat di audit log."
        footer={
          draft && (
            <>
              {draft.id && (
                <AdminButton
                  variant="danger"
                  icon="trash"
                  disabled={busy || uploading}
                  className="mr-auto"
                  onClick={() => setToDelete(items.find((p) => p.id === draft.id) ?? null)}
                >
                  Hapus
                </AdminButton>
              )}
              <AdminButton onClick={() => setDraft(null)}>Batal</AdminButton>
              <AdminButton variant="primary" icon="check" disabled={busy || uploading} onClick={() => void submit()}>
                {busy ? "Menyimpan…" : "Simpan"}
              </AdminButton>
            </>
          )
        }
      >
        {draft && errors && (
          <div className="flex flex-col gap-4">
            <Field label="Nama produk" hint={touched && errors.name ? <span className="text-danger">{errors.name}</span> : `${draft.name.length}/150`}>
              {(id) => <TextInput id={id} maxLength={150} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
            </Field>
            <Field label="Deskripsi (opsional)">
              {(id) => <TextArea id={id} rows={4} maxLength={5000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Harga tampilan (Rp)" hint={touched && errors.price ? <span className="text-danger">{errors.price}</span> : "Hanya tampilan; harga final di Orderonline.id."}>
                {(id) => <TextInput id={id} inputMode="numeric" value={draft.displayPrice} onChange={(e) => setDraft({ ...draft, displayPrice: e.target.value.replace(/\D/g, "") })} />}
              </Field>
              <Field label="Status">
                {(id) => (
                  <SelectInput
                    id={id}
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as Status })}
                    options={(Object.keys(STATUS_LABEL) as Status[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
                  />
                )}
              </Field>
              <Field label="Urutan tampil">
                {(id) => <TextInput id={id} inputMode="numeric" value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value.replace(/\D/g, "") })} />}
              </Field>
            </div>
            <Field label="Tautan checkout Orderonline.id" hint={touched && errors.url ? <span className="text-danger">{errors.url}</span> : "Wajib HTTPS dan berdomain orderonline.id."}>
              {(id) => <TextInput id={id} type="url" value={draft.checkoutUrl} onChange={(e) => setDraft({ ...draft, checkoutUrl: e.target.value })} />}
            </Field>
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-canvas px-4 py-3">
              <span className="flex flex-col">
                <span className="text-sm font-medium">Tawarkan setelah unduh sertifikat</span>
                <span className="text-xs text-ink-muted">Produk tayang ini ditonjolkan di halaman sertifikat peserta.</span>
              </span>
              <Toggle checked={draft.isFeaturedUpsell} onChange={(v) => setDraft({ ...draft, isFeaturedUpsell: v })} label="Tawarkan setelah unduh sertifikat" />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">Foto produk ({draft.images.length}/10)</span>
              <div className="flex flex-wrap gap-3">
                {draft.images.map((key, i) => (
                  <div key={key} className="relative size-24 overflow-hidden rounded-2xl bg-canvas">
                    {/* eslint-disable-next-line @next/next/no-img-element -- gambar privat dilayani route admin */}
                    <img src={imageSrc(key)} alt={`Foto ${i + 1}`} className="size-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, images: draft.images.filter((k) => k !== key) })}
                      className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-full bg-surface/90 text-danger shadow"
                    >
                      <Icon name="trash" size={14} />
                      <span className="sr-only">Hapus foto {i + 1}</span>
                    </button>
                  </div>
                ))}
                {draft.images.length < 10 && (
                  <label className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line text-xs text-ink-muted hover:bg-canvas">
                    <Icon name={uploading ? "refresh" : "image"} size={20} />
                    {uploading ? "Mengunggah…" : "Tambah foto"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => {
                        void onFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
              <span className="text-xs text-ink-muted">JPG, PNG, atau WebP maksimal 4 MB. Foto otomatis dipotong persegi (rasio 1:1) dari tengah. Foto pertama menjadi sampul katalog.</span>
            </div>
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        title={toDelete ? `Hapus "${toDelete.name}"?` : "Hapus produk?"}
        text="Produk hilang dari katalog peserta dan daftar admin, dan foto produknya ikut dihapus. Tindakan ini tidak bisa dibatalkan dari panel dan tercatat di audit log. Bila hanya ingin menyembunyikan sementara, pakai Sembunyikan."
        confirmLabel="Ya, hapus produk"
        onConfirm={() => {
          if (toDelete) void removeProduct(toDelete);
        }}
      />
    </>
  );
}

/**
 * Potong foto ke persegi (rasio 1:1, bagian tengah) dan perkecil sisi maksimal 1200 px.
 * Bila browser gagal membaca gambar, berkas asli dikirim apa adanya (validasi tetap di server).
 */
async function cropToSquare(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    if (bitmap.width === bitmap.height && side <= 1200) { bitmap.close(); return file; }
    const out = Math.min(side, 1200);
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) { bitmap.close(); return file; }
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
    bitmap.close();
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
    if (!blob) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + (type === "image/jpeg" ? ".jpg" : ".png");
    return new File([blob], name, { type });
  } catch {
    return file;
  }
}

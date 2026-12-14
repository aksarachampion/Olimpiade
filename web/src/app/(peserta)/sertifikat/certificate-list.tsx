"use client";

import Link from "next/link";
import { useRef, useState, type MouseEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Icon } from "@/components/ui/icon";
import { Badge, Button, Card, IconTile, cx } from "@/components/ui/primitives";
import {
  formatCode,
  verifyPath,
  type Certificate,
} from "@/lib/sample/sertifikat";
import { VerificationQr } from "./verification-qr";

type Pending = { id: string; subject: string; event: string; status: string; note: string };

/** Produk merchandise unggulan (is_featured_upsell) untuk tawaran setelah unduh. */
export type UpsellProduct = {
  name: string;
  description: string | null;
  priceLabel: string;
  imageUrl: string | null;
  buyHref: string;
};

export function CertificateList({
  certificates,
  pending,
  upsell,
}: {
  certificates: Certificate[];
  pending: readonly Pending[];
  upsell: UpsellProduct | null;
}) {
  const reduce = useReducedMotion();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [offer, setOffer] = useState<{ cert: Certificate; product: UpsellProduct; n: number } | null>(null);
  const [copied, setCopied] = useState<{ id: string; ok: boolean } | null>(null);

  function onDownload(cert: Certificate) {
    // Unduhan berjalan lewat tautan; tawaran merchandise (FC-09) muncul bila ada produk unggulan.
    if (!upsell) return;
    setOffer((o) => ({ cert, product: upsell, n: (o?.n ?? 0) + 1 }));
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
  }

  async function onCopy(cert: Certificate) {
    const url = `${window.location.origin}${verifyPath(cert.code)}`;
    let ok = true;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      ok = false;
    }
    setCopied({ id: cert.id, ok });
    window.setTimeout(() => setCopied((c) => (c?.id === cert.id ? null : c)), 2000);
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function onBackdrop(e: MouseEvent<HTMLDialogElement>) {
    if (e.target === e.currentTarget) closeDialog();
  }

  return (
    <>
      <section aria-labelledby="sertifikat-terbit" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="sertifikat-terbit" className="text-lg font-semibold tracking-tight">
            Sertifikat terbit
          </h2>
          <span className="tabular text-sm text-ink-muted">{certificates.length} dokumen</span>
        </div>

        {certificates.length === 0 ? (
          <Card className="text-center text-sm text-ink-muted">
            Sertifikat akan tersedia setelah hasil diumumkan.
          </Card>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-5">
            {certificates.map((c, i) => {
              const isWinner = c.type === "Juara";
              const copyState = copied?.id === c.id ? copied : null;
              return (
                <motion.li
                  key={c.id}
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: reduce ? 0 : i * 0.06, ease: "easeOut" }}
                >
                  <Card as="article" className="flex h-full flex-col gap-5">
                    <div className="flex items-start gap-3.5">
                      <IconTile tone={isWinner ? "navy" : "blue"}>
                        <Icon name="medal" />
                      </IconTile>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={isWinner ? "lime" : "blue"}>{c.type}</Badge>
                          <Badge tone="green">
                            <Icon name="check" size={12} strokeWidth={2.6} />
                            Terbit
                          </Badge>
                        </div>
                        <h3 className="text-base font-semibold tracking-tight">{c.title}</h3>
                        <p className="text-sm text-ink-muted">
                          {c.subject} · {c.level}
                        </p>
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                      <div className="col-span-2 flex flex-col gap-0.5">
                        <dt className="text-xs text-ink-muted">Event</dt>
                        <dd className="font-medium">{c.event}</dd>
                      </div>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <dt className="text-xs text-ink-muted">Nomor sertifikat</dt>
                        <dd className="tabular truncate font-medium">{c.number}</dd>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-xs text-ink-muted">Tanggal terbit</dt>
                        <dd className="font-medium">{c.issuedLabel}</dd>
                      </div>
                    </dl>

                    <div className="flex items-center gap-4 rounded-2xl bg-canvas p-3.5">
                      <VerificationQr code={c.code} className="size-[76px] flex-none p-1.5" />
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="text-xs text-ink-muted">Kode verifikasi</span>
                        <span className="tabular text-[13px] font-semibold tracking-wide break-all">
                          {formatCode(c.code)}
                        </span>
                        <Link
                          href={verifyPath(c.code)}
                          className="inline-flex min-h-9 items-center gap-1 self-start text-xs font-semibold text-brand-blue-deep hover:underline"
                        >
                          Buka halaman verifikasi
                          <Icon name="arrowUpRight" size={14} />
                        </Link>
                      </div>
                    </div>

                    <div className="mt-auto flex flex-wrap gap-2.5">
                      <a
                        href={c.pdfHref}
                        target="_blank"
                        rel="noopener"
                        download
                        onClick={() => onDownload(c)}
                        aria-label={`Unduh PDF ${c.title} ${c.subject}`}
                        className={cx(
                          "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-[18px] text-sm font-bold transition",
                          isWinner
                            ? "bg-brand-navy text-white hover:bg-[#1b1e33] dark:bg-brand-blue dark:hover:bg-brand-blue-deep"
                            : "bg-brand-blue text-white hover:bg-brand-blue-deep",
                        )}
                      >
                        <Icon name="download" size={18} />
                        Unduh PDF
                      </a>
                      <Button variant="outline" onClick={() => onCopy(c)} className="flex-1">
                        <Icon name={copyState?.ok ? "check" : "qr"} size={18} className={cx(copyState?.ok && "text-success")} />
                        {copyState ? (copyState.ok ? "Tersalin" : "Gagal menyalin") : "Salin tautan verifikasi"}
                      </Button>
                    </div>
                    <span aria-live="polite" className="sr-only">
                      {copyState?.ok ? "Tautan verifikasi tersalin" : ""}
                    </span>
                  </Card>
                </motion.li>
              );
            })}
          </ul>
        )}
      </section>

      {pending.length > 0 && (
        <section aria-labelledby="sertifikat-proses" className="flex flex-col gap-4">
          <h2 id="sertifikat-proses" className="text-lg font-semibold tracking-tight">
            Belum tersedia
          </h2>
          <Card className="flex flex-col divide-y divide-line-soft p-0 sm:p-0">
            {pending.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-4 p-5 sm:px-6">
                <IconTile tone="gray">
                  <Icon name="clock" />
                </IconTile>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold">{p.subject}</span>
                    <Badge tone="blue">
                      <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-brand-blue" />
                      {p.status}
                    </Badge>
                  </div>
                  <span className="text-sm text-ink-muted">
                    {p.event} · {p.note}
                  </span>
                </div>
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* UI-PAR-19: Tawaran Upgrade Merchandise (FC-09). <dialog> bawaan menangani fokus & Escape. */}
      <dialog
        ref={dialogRef}
        aria-labelledby="tawaran-judul"
        onClick={onBackdrop}
        className="m-auto w-[min(440px,calc(100vw-32px))] overflow-visible rounded-[28px] bg-transparent p-0 text-ink backdrop:bg-brand-navy/45 backdrop:backdrop-blur-sm max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-none"
      >
        {offer && (
          <motion.div
            key={offer.n}
            initial={reduce ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="relative flex flex-col gap-5 rounded-[28px] bg-surface p-6 shadow-[0_24px_60px_rgba(37,41,67,0.22)] max-sm:min-h-dvh max-sm:justify-center max-sm:rounded-none"
          >
            <button
              type="button"
              aria-label="Tutup"
              onClick={closeDialog}
              className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-canvas hover:text-ink"
            >
              <Icon name="close" size={20} />
            </button>

            <div className="flex flex-col gap-1.5 pr-10">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-success">
                <Icon name="check" size={14} strokeWidth={2.6} />
                {offer.cert.title} sedang diunduh
              </span>
              <h2 id="tawaran-judul" className="text-xl leading-snug font-semibold tracking-tight">
                Abadikan prestasimu dengan {offer.product.name}
              </h2>
            </div>

            <div className="flex items-center gap-4 rounded-3xl border border-line p-3">
              <div className="relative flex size-24 flex-none items-center justify-center overflow-hidden rounded-2xl bg-canvas text-ink-muted">
                {offer.product.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={offer.product.imageUrl} alt={offer.product.name} className="absolute inset-0 size-full object-cover" />
                ) : (
                  <Icon name="image" size={32} strokeWidth={1.6} />
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Badge tone="lime" className="self-start">Upgrade</Badge>
                <span className="text-[15px] font-semibold">{offer.product.name}</span>
                {offer.product.description && (
                  <span className="line-clamp-2 text-[13px] text-ink-muted">{offer.product.description}</span>
                )}
                <span className="tabular text-sm font-semibold">{offer.product.priceLabel}</span>
              </div>
            </div>

            <p className="text-center text-lg font-semibold tracking-tight">Tertarik?</p>

            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="outline" onClick={closeDialog}>
                Tidak
              </Button>
              <a
                href={offer.product.buyHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={closeDialog}
                aria-label={`Beli ${offer.product.name} di Orderonline.id (tab baru)`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-lime px-[18px] text-sm font-bold text-brand-navy transition hover:brightness-95"
              >
                Ya, lihat
                <Icon name="arrowUpRight" size={16} />
              </a>
            </div>
          </motion.div>
        )}
      </dialog>
    </>
  );
}

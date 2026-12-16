"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AddSubjects } from "./add-subjects";
import { Icon } from "@/components/ui/icon";
import { Badge, cx } from "@/components/ui/primitives";
import { formatRupiah } from "@/lib/sample/event";
import { readJson } from "@/lib/read-json";

type Registration = {
  id: string;
  status: string;
  registrationType: "FREE" | "VIP";
  subjects: Array<{ competitionSubjectId: string; competitionSubject?: { subject?: { name?: string } } | null }>;
};
type EventConfig = {
  competition: { id: string; name: string; groupLink?: string | null };
  subjects: Array<{ id: string; name: string }>;
  maxSubjectsFree: number;
  maxSubjectsVip: number;
  pricing: { vipPrice: string; vipIncludedSubjects: number; vipExtraSubjectPrice: string };
  existingRegistration: Registration | null;
};
type Payment = { amount: string; status: string; purpose: string; registration?: { id: string } | null };

/** eventId = event yang sedang dipilih di halaman /event (null = event aktif default). */
export function MySubjectsCard({ eventId = null }: { eventId?: string | null } = {}) {
  const [config, setConfig] = useState<EventConfig | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [configResponse, paymentResponse] = await Promise.all([
        fetch(`/api/registrations/free-config${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`, { cache: "no-store" }),
        fetch("/api/payments", { cache: "no-store" }),
      ]);
      const configBody = await readJson<{ config?: EventConfig | null; error?: unknown }>(configResponse);
      const paymentBody = await readJson<{ payments?: Payment[] }>(paymentResponse);
      const configError = configBody.error as { message?: string } | string | undefined;
      if (!configResponse.ok) throw new Error((typeof configError === "string" ? configError : configError?.message) || "Data pendaftaran tidak dapat dimuat.");
      if (!paymentResponse.ok) throw new Error(paymentBody.error?.message ?? "Riwayat pembayaran tidak dapat dimuat.");
      setConfig(configBody.config ?? null);
      setPayments(paymentBody.payments ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Data event gagal dimuat.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const registration = config?.existingRegistration ?? null;
  const owned = (registration?.subjects ?? []).flatMap((item) => {
    const name = item.competitionSubject?.subject?.name?.trim();
    if (!name) {
      console.warn("[my-subjects-card] registration subject relation is incomplete", { registrationId: registration?.id, competitionSubjectId: item.competitionSubjectId });
      return [];
    }
    return [{ id: item.competitionSubjectId, name }];
  });
  // Batas tambah mapel = batas server (payments/service.ts → maxSubjectsVip) untuk kedua jalur:
  // peserta Gratis boleh menambah melewati batas pendaftaran Gratis, mapel ke-6 dst. dibayar lewat QRIS.
  const maxSubjects = config?.maxSubjectsVip ?? 0;
  const room = registration ? maxSubjects - owned.length : 0;
  // Hanya pembayaran milik pendaftaran event ini (bukan semua event).
  const eventPayments = registration ? payments.filter((payment) => payment.registration?.id === registration.id) : [];
  const totalPaid = eventPayments.filter((payment) => payment.status === "PAID").reduce((total, payment) => total + Number(payment.amount), 0);
  const pendingCount = eventPayments.filter((payment) => ["PENDING", "PROCESSING", "PENDING_VERIFICATION", "REJECTED"].includes(payment.status)).length;
  const active = registration?.status === "ACTIVE";
  const statusLabel = registration ? ({ ACTIVE: "Aktif", PENDING_REVIEW: "Menunggu verifikasi", AWAITING_PAYMENT: "Menunggu pembayaran", REJECTED: "Perlu perbaikan" } as Record<string, string>)[registration.status] ?? registration.status : "Belum terdaftar";

  return (
    <section id="mapel-kamu" aria-labelledby="my-subjects-title" className="flex flex-col gap-4 rounded-3xl border-2 border-brand-blue bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-2"><h2 id="my-subjects-title" className="text-lg font-bold">Mapel kamu di event ini</h2><Badge tone={active ? "lime" : "blue"}>{statusLabel}</Badge></span>
          <span className="text-[13px] text-ink-muted">{config?.competition.name ?? (loading ? "Memuat event…" : "Belum ada event aktif")}
            {registration && <>{" · "}<Link href="/pembayaran" className={cx("tabular font-semibold hover:underline", totalPaid > 0 ? "text-success" : "text-ink-muted")}>{totalPaid > 0 ? `Dibayar ${formatRupiah(totalPaid)}` : "Belum ada pembayaran lunas"}</Link></>}
            {pendingCount > 0 && <> · <Link href="/pembayaran" className="font-semibold text-warning hover:underline">{pendingCount} tagihan belum final</Link></>}
          </span>
        </div>
        {active && config?.competition.groupLink && <a href={config.competition.groupLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-brand-blue px-4 py-2 text-sm font-bold text-brand-blue-deep hover:bg-brand-blue-soft">Gabung grup event <Icon name="arrowUpRight" size={16} /></a>}
        {active && room > 0 && !adding && <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-blue px-4 text-[13px] font-bold text-white transition hover:bg-brand-blue-deep dark:hover:text-brand-navy"><Icon name="plus" size={16} /> Tambah mapel (+{formatRupiah(Number(config?.pricing.vipExtraSubjectPrice ?? 10_000))}/mapel setelah {registration?.registrationType === "FREE" ? 5 : config?.pricing.vipIncludedSubjects ?? 5} mapel)</button>}
      </div>
      {loading && <p role="status" className="text-sm text-ink-muted">Memuat data pendaftaran…</p>}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {!loading && !registration && <p className="text-[13px] text-ink-muted">Belum ada pendaftaran pada event yang sedang dibuka.</p>}
      {registration && !active && <p className="text-[13px] text-ink-muted">Mata pelajaran dapat ditambah setelah pendaftaran berstatus aktif.</p>}
      {registration && <ul className="flex flex-wrap gap-2">{owned.map(({ id, name }) => <li key={id} className={cx("flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold", "bg-brand-blue-soft text-brand-blue-deep")}><Icon name="check" size={14} />{name}</li>)}</ul>}
      {adding && registration && config && <AddSubjects registrationId={registration.id} availableSubjects={config.subjects} ownedSubjects={owned} maxSubjects={maxSubjects} registrationType={registration.registrationType} pricing={{ vipPrice: Number(config.pricing.vipPrice), vipIncludedSubjects: config.pricing.vipIncludedSubjects, vipExtraSubjectPrice: Number(config.pricing.vipExtraSubjectPrice) }} onClose={() => setAdding(false)} onChanged={() => void refresh()} />}
    </section>
  );
}

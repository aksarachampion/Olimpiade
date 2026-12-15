import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/primitives";
import { requireAdmin } from "@/server/auth/session";
import { PasswordCard, SessionsCard } from "@/app/(peserta)/pengaturan/account-settings";

export const metadata: Metadata = { title: "Akun Saya" };

// Label peran ditulis di sini (bukan dari session-user.tsx yang "use client").
const ROLE_LABEL = { SUPER_ADMIN: "Super Admin", ADMIN: "Panitia", EXAMINER: "Penyusun Soal", PARTICIPANT: "Peserta" } as const;

/**
 * UI-ADM-22 — Akun Saya: semua staf (SUPER_ADMIN, ADMIN, EXAMINER) bisa mengganti password
 * sendiri, mis. password sementara dari "Tambah staf". Memakai server action changePassword
 * yang sama dengan peserta (sesi di perangkat lain dicabut, tercatat di audit log).
 */
export default async function AkunSayaPage() {
  const user = await requireAdmin();
  return (
    <>
      <PageHeader title="Akun Saya" subtitle="Data akun staf Anda dan penggantian password." showBack={false} />
      <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <PasswordCard ctx={{ email: user.email, name: user.name }} />
        <div className="flex flex-col gap-5">
          <Card as="section" className="flex flex-col gap-4" aria-labelledby="akun-title">
            <h2 id="akun-title" className="text-lg font-semibold tracking-tight">
              Data akun
            </h2>
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex flex-col gap-0.5">
                <dt className="text-[13px] font-semibold text-ink-muted">Nama</dt>
                <dd className="break-words">{user.name}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[13px] font-semibold text-ink-muted">Email</dt>
                <dd className="break-all">{user.email}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[13px] font-semibold text-ink-muted">Peran</dt>
                <dd>
                  <span className="rounded-full bg-brand-lime px-2 py-0.5 text-[12px] font-bold text-brand-navy">{ROLE_LABEL[user.role]}</span>
                </dd>
              </div>
            </dl>
            <p className="text-[13px] text-ink-muted">Nama, email, dan peran hanya dapat diubah oleh Super Admin di menu Pengguna Staf.</p>
          </Card>
          <SessionsCard />
        </div>
      </div>
    </>
  );
}

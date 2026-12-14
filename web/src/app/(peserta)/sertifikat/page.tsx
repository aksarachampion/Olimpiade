import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Note } from "@/components/ui/primitives";
import { redirect } from "next/navigation";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { listMyCertificates, MAX_CERTIFICATE_EVENTS } from "@/server/modules/certificates/service";
import { listActiveProducts } from "@/server/modules/merchandise/service";
import { toMerchView } from "@/server/modules/merchandise/view";
import { CertificateList } from "./certificate-list";

export const metadata: Metadata = { title: "Sertifikat" };

// Sertifikat per mata pelajaran dari hasil ranking terpublikasi (lihat lib/medal).
export default async function SertifikatPage() {
  await requireParticipant();
  const actor = await getCurrentActor();
  if (!actor) redirect("/login");
  const [rows, products] = await Promise.all([listMyCertificates(actor.id), listActiveProducts()]);
  // Tawaran setelah unduh hanya memakai produk aktif yang ditandai unggulan oleh panitia.
  const featured = products.find((p) => p.isFeaturedUpsell);
  const upsell = featured ? toMerchView(featured) : null;

  const certificates = rows
    .filter((r) => r.status === "ISSUED")
    .map((r) => ({
      id: r.id,
      type: r.predikat === "Peserta Aktif" ? ("Partisipasi" as const) : ("Juara" as const),
      title: `${r.medalLabel} · ${r.predikat}`,
      holder: r.recipientName,
      school: r.schoolName,
      event: r.event,
      subject: r.subject,
      level: r.level,
      number: r.number,
      code: r.verificationCode,
      issuedLabel: r.issuedAt ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(r.issuedAt) : "-",
      status: "VALID" as const,
      pdfHref: `/api/sertifikat/${r.id}/pdf`,
    }));

  const pending = rows
    .filter((r) => r.status === "PENDING")
    .map((r) => ({ id: r.id, subject: r.subject, event: r.event, status: "Sedang diproses", note: "Sertifikat akan tersedia setelah PDF dibuat." }));

  return (
    <>
      <PageHeader
        title="Sertifikat"
        subtitle="Satu sertifikat untuk setiap mata pelajaran sesuai medal yang kamu raih"
      />
      <CertificateList certificates={certificates} pending={pending} upsell={upsell} />
      <Note className="flex items-start gap-3">
        <Icon name="info" size={18} className="mt-0.5 flex-none text-brand-blue" />
        <span>
          Sertifikat hanya tersedia untuk maksimal {MAX_CERTIFICATE_EVENTS} event terbaru. Sertifikat dari event yang lebih lama akan kedaluwarsa dan tidak dapat diakses kembali.
        </span>
      </Note>
      <Note className="flex items-start gap-3">
        <Icon name="shield" size={18} className="mt-0.5 flex-none text-brand-blue" />
        <span>
          Setiap sertifikat memiliki nomor unik dan kode verifikasi. Siapa pun dapat
          memeriksa keasliannya lewat kode QR atau di halaman{" "}
          <Link href="/verifikasi-sertifikat" className="font-semibold text-brand-blue-deep hover:underline">
            Verifikasi Sertifikat
          </Link>
          .
        </span>
      </Note>
    </>
  );
}

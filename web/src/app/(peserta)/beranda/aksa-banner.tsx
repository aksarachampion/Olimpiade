import { Mascot } from "@/components/brand/mascot";
import { Icon } from "@/components/ui/icon";
import { ButtonLink } from "@/components/ui/primitives";
import type { listMyExams } from "@/server/modules/exams/service";
import { registrationStatusText, type CurrentRegistration } from "@/server/modules/registrations/current-registration";

type Exam = Awaited<ReturnType<typeof listMyExams>>[number];

const when = (d: Date) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(d);

/** Pesan Aksa disusun dari data pendaftaran dan ujian yang sudah ada; tidak menyimpan apa pun. */
function message(registration: CurrentRegistration | null, exams: Exam[]) {
  if (!registration) return { text: "Belum ada event yang kamu ikuti. Pilih event dan mulai perjalananmu.", href: "/event", cta: "Pilih event" };
  const event = registration.competition.name;
  if (registration.status !== "ACTIVE") {
    return { text: `Pendaftaran ${event}: ${registrationStatusText(registration).toLowerCase()}.`, href: "/event/daftar", cta: "Cek pendaftaran" };
  }
  const done = exams.filter((e) => e.phase === "DONE").length;
  const tryout = exams.some((e) => e.competitionSubject.subject.tryoutSubtest !== null);
  const progress = tryout ? `Progres Try Out: ${done} dari ${exams.length} subtes. ` : "";
  if (exams.length > 0 && done === exams.length) {
    return { text: `Kamu sudah menyelesaikan semua tantangan di ${event}. Yuk lihat hasilmu!`, href: "/hasil", cta: "Lihat hasil" };
  }
  const open = exams.find((e) => e.phase === "IN_PROGRESS" || e.phase === "OPEN");
  if (open) {
    return { text: `${progress}${open.competitionSubject.subject.name.replace(/^TO · /, "")} sudah bisa dikerjakan.`, href: `/ujian/${open.registrationSubjectId}`, cta: "Mulai ujian" };
  }
  const next = exams.find((e) => e.phase === "UPCOMING" || e.phase === "LOBBY");
  if (next?.phase === "LOBBY") {
    return { text: `${progress}Semangat! ${next.competitionSubject.subject.name.replace(/^TO · /, "")} sebentar lagi dibuka.`, href: "/kompetisi", cta: "Siap-siap", excited: true };
  }
  if (next) {
    return { text: `${progress}Pengingat: ${next.competitionSubject.subject.name.replace(/^TO · /, "")} dibuka ${when(next.competitionSubject.windowStartAt)} WIB.`, href: "/kompetisi", cta: "Lihat jadwal" };
  }
  return { text: `${progress}Pantau jadwal dan pengumuman ${event}.`, href: "/kompetisi", cta: "Kompetisi saya" };
}

export function AksaBanner({ registration, exams }: { registration: CurrentRegistration | null; exams: Exam[] }) {
  const m = message(registration, exams);
  // Ekspresi mengikuti keadaan: jadwal → bawa jam, ditinjau → menunggu, selesai → selebrasi.
  const waiting = registration && registration.status !== "ACTIVE" && registration.status !== "AWAITING_PAYMENT" && registration.status !== "REJECTED";
  const pose = waiting ? "menunggu" : m.cta === "Lihat jadwal" || m.cta === "Siap-siap" ? "jam" : m.cta === "Lihat hasil" ? "selebrasi" : "melambai";
  return (
    <section aria-label="Sapaan Aksa" className="bg-hero-gradient relative overflow-hidden rounded-3xl text-white">
      <span aria-hidden="true" className="absolute -top-16 right-24 size-56 rounded-full bg-white/10" />
      <span aria-hidden="true" className="absolute top-6 right-[38%] hidden size-3 rotate-45 bg-[#ffc94d] sm:block" />
      <div className="relative flex min-h-[190px] items-center gap-3 sm:min-h-[220px]">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-3 py-6 pl-6 sm:pl-8">
          <h2 className="text-xl leading-tight font-bold tracking-tight sm:text-[28px]">Halo, Champion! Siap menaklukkan tantangan hari ini?</h2>
          <p className="max-w-[520px] text-sm leading-relaxed">{m.text}</p>
          <ButtonLink href={m.href} variant="lime">
            {m.cta} <Icon name="arrowRight" size={18} />
          </ButtonLink>
        </div>
        <div className="relative w-[112px] flex-none self-stretch sm:w-[200px]">
          {"excited" in m && <span aria-hidden="true" className="aksa-mark absolute top-3 left-0 text-3xl text-[#ffc94d]">✦</span>}
          <Mascot pose={pose} alt="Aksa, maskot Aksara Champion" sizes="(min-width: 640px) 220px, 120px" float className="absolute right-0 bottom-0 w-full sm:right-4 sm:w-[176px]" />
        </div>
      </div>
    </section>
  );
}

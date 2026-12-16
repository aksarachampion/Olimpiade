import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, LegalPage, List, Ph, type LegalSection } from "@/components/legal/legal-page";
import { LEGAL_PATHS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Syarat & Ketentuan",
  description: "Syarat dan ketentuan penggunaan platform olimpiade online Aksara Champion.",
  alternates: { canonical: LEGAL_PATHS.terms },
};

const privacyLink = (
  <Link href={LEGAL_PATHS.privacy} className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">
    Kebijakan Privasi
  </Link>
);

const sections: LegalSection[] = [
  {
    id: "umum",
    title: "Ketentuan umum",
    body: (
      <>
        <p>
          Aksara Champion adalah platform olimpiade akademik online untuk pelajar SD/MI, SMP/MTs, SMA/MA, dan
          mahasiswa perguruan tinggi, yang diselenggarakan oleh <Ph>[Nama penyelenggara]</Ph> (&ldquo;panitia&rdquo;).
        </p>
        <p>
          Dengan membuat akun, mendaftar event, atau mengikuti ujian di Aksara Champion, kamu menyatakan telah membaca,
          memahami, dan menyetujui Syarat &amp; Ketentuan ini serta {privacyLink}. Jika tidak setuju, mohon tidak
          menggunakan platform ini.
        </p>
        <p>
          Peserta yang belum dewasa menurut hukum (termasuk seluruh peserta jenjang SD/MI dan SMP/MTs) wajib menggunakan
          platform ini dengan sepengetahuan dan persetujuan orang tua atau wali.
        </p>
      </>
    ),
  },
  {
    id: "akun",
    title: "Akun peserta",
    body: (
      <List
        items={[
          "Data yang kamu isi saat mendaftar (nama lengkap, email, tanggal lahir, nomor WhatsApp, alamat, jenjang pendidikan, dan asal sekolah/kampus) harus benar dan milikmu sendiri. Nama dan asal sekolah dipakai apa adanya di papan peringkat dan sertifikat.",
          "Satu orang hanya boleh memiliki satu akun. Email adalah identitas login dan tidak dapat diubah dari halaman profil.",
          "Perubahan jenjang atau kelas dibatasi (saat ini paling cepat 3 bulan sejak perubahan terakhir) untuk menjaga keadilan kompetisi.",
          "Kamu bertanggung jawab menjaga kerahasiaan password dan seluruh aktivitas di akunmu. Jangan membagikan akun atau password kepada siapa pun, termasuk yang mengaku panitia.",
          <>Segera hubungi <ContactLink /> bila kamu menduga akunmu digunakan orang lain.</>,
          "Panitia dapat menonaktifkan atau membatasi akun yang terindikasi memakai data palsu, dimiliki ganda, atau melanggar ketentuan ini.",
        ]}
      />
    ),
  },
  {
    id: "pendaftaran",
    title: "Pendaftaran event",
    body: (
      <>
        <List
          items={[
            "Setiap akun hanya dapat memiliki satu pendaftaran untuk setiap event. Mata pelajaran tambahan ditambahkan ke pendaftaran yang sama sesuai batas yang berlaku.",
            "Event menyediakan jalur Gratis dan jalur VIP. Jumlah mata pelajaran, harga, jadwal, dan benefit tiap jalur ditetapkan per event dan ditampilkan di halaman event.",
            "Jalur Gratis mensyaratkan bukti tugas promosi yang ditetapkan panitia untuk event tersebut (misalnya follow Instagram, unggah twibbon, tag teman di komentar, membagikan poster ke Story dan ke grup). Pendaftaran Gratis aktif setelah bukti ditinjau dan disetujui panitia; panitia dapat meminta perbaikan atau menolak bukti yang tidak sesuai.",
            "Mata pelajaran di luar kuota jalur Gratis dikenakan biaya sesuai ketentuan event.",
            "Jalur VIP aktif setelah pembayaran diverifikasi panitia.",
            "Pendaftaran yang belum aktif dapat dibatalkan peserta. Pendaftaran yang sudah aktif tidak dapat dibatalkan dari platform.",
          ]}
        />
      </>
    ),
  },
  {
    id: "pembayaran",
    title: "Pembayaran",
    body: (
      <List
        items={[
          "Pembayaran dilakukan melalui QRIS yang ditampilkan di platform, sebesar nominal yang tertera pada tagihan.",
          "Setelah membayar, peserta mengunggah bukti pembayaran. Pembayaran diverifikasi secara manual oleh panitia, sehingga aktivasi tidak selalu instan.",
          "Setiap tagihan memiliki batas waktu. Tagihan yang melewati batas waktu dapat kedaluwarsa dan perlu dibuat ulang.",
          "Panitia dapat menolak bukti pembayaran yang tidak terbaca, tidak sesuai nominal, atau terindikasi tidak asli. Pemalsuan bukti pembayaran dapat mengakibatkan pendaftaran dibatalkan dan akun dinonaktifkan.",
          <>Pastikan hanya membayar ke QRIS resmi yang tampil di platform. Panitia tidak pernah meminta transfer ke rekening pribadi <Ph>[sesuaikan dengan kebijakan panitia]</Ph>.</>,
        ]}
      />
    ),
  },
  {
    id: "refund",
    title: "Pengembalian dana",
    body: (
      <>
        <p>
          Biaya pendaftaran yang sudah diverifikasi pada prinsipnya <b>tidak dapat dikembalikan</b>, termasuk bila peserta
          tidak hadir atau tidak menyelesaikan ujian.
        </p>
        <p>Pengembalian dana dapat diproses setelah diverifikasi panitia dalam kondisi berikut:</p>
        <List
          items={[
            "pembayaran ganda untuk tagihan atau mata pelajaran yang sama;",
            "pembayaran melebihi batas mata pelajaran atau masuk setelah pendaftaran dibatalkan;",
            "event dibatalkan oleh panitia;",
            <>kondisi lain yang ditetapkan panitia <Ph>[lengkapi bila ada]</Ph>.</>,
          ]}
        />
        <p>
          Pengajuan dilakukan melalui <ContactLink /> dengan menyertakan bukti pembayaran. Pengembalian diproses dalam{" "}
          <Ph>[jangka waktu refund, mis. 14 hari kerja]</Ph> melalui <Ph>[metode pengembalian dana]</Ph>.
        </p>
      </>
    ),
  },
  {
    id: "ujian",
    title: "Pelaksanaan ujian",
    body: (
      <>
        <List
          items={[
            "Ujian dilaksanakan secara online sesuai jadwal tiap mata pelajaran. Peserta bertanggung jawab atas perangkat, browser, dan koneksi internet yang dipakai; gunakan fitur cek perangkat sebelum ujian.",
            "Jawaban disimpan otomatis. Saat waktu habis, ujian dikirim otomatis.",
            "Selama ujian, sistem mencatat aktivitas untuk menjaga kejujuran, antara lain: berpindah tab atau jendela, keluar dari layar penuh, membuka ujian di lebih dari satu tab, percobaan salin/tempel, serta saat perangkat offline dan tersambung kembali.",
            "Peserta wajib mengerjakan sendiri. Dilarang menggunakan joki, meminta bantuan pihak lain, menyebarkan soal atau jawaban, maupun memakai alat otomatis.",
            "Panitia dapat meninjau catatan aktivitas dan bukti lain, lalu memberikan peringatan, membatalkan nilai, mendiskualifikasi, atau mencabut sertifikat peserta yang terbukti melanggar.",
            "Gangguan teknis yang berasal dari perangkat atau jaringan peserta bukan tanggung jawab panitia. Gangguan pada sisi platform akan ditangani sesuai kebijakan panitia.",
          ]}
        />
      </>
    ),
  },
  {
    id: "hasil",
    title: "Penilaian, peringkat, dan pengumuman",
    body: (
      <List
        items={[
          "Penilaian mengikuti aturan skor yang ditetapkan untuk tiap event. Peringkat dan medali ditentukan dari hasil yang diterbitkan panitia.",
          "Nama, asal sekolah, nilai, dan peringkat peserta dapat ditampilkan di papan peringkat dan pengumuman hasil.",
          <>Keberatan atas hasil dapat diajukan melalui <ContactLink /> paling lambat <Ph>[masa sanggah, mis. 3 hari setelah pengumuman]</Ph>. Keputusan panitia setelah masa sanggah bersifat final.</>,
        ]}
      />
    ),
  },
  {
    id: "sertifikat",
    title: "Sertifikat",
    body: (
      <List
        items={[
          "Sertifikat peserta dan sertifikat/piagam pemenang diterbitkan dalam bentuk PDF setelah hasil diumumkan dan dapat diunduh dari dashboard.",
          <>Setiap sertifikat memiliki kode verifikasi dan kode QR. Siapa pun yang memegang kode tersebut dapat memeriksa keasliannya di halaman <Link href="/verifikasi-sertifikat" className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">Verifikasi Sertifikat</Link>, yang menampilkan nama penerima, asal sekolah, event, mata pelajaran, dan status/predikat.</>,
          "Panitia dapat mencabut sertifikat yang diterbitkan karena kesalahan data atau pelanggaran; status pencabutan akan terlihat di halaman verifikasi.",
          "Dilarang mengubah, memalsukan, atau mengklaim sertifikat milik orang lain.",
        ]}
      />
    ),
  },
  {
    id: "konten",
    title: "Konten unggahan peserta",
    body: (
      <List
        items={[
          "Peserta dapat mengunggah foto twibbon, tangkapan layar bukti persyaratan (misalnya dari Instagram), dan bukti pembayaran. Pastikan unggahan milikmu sendiri, tidak melanggar hak orang lain, dan tidak memuat konten yang tidak pantas.",
          "Unggahan dipakai panitia untuk memverifikasi pendaftaran dan pembayaran. Penggunaan untuk keperluan lain, misalnya publikasi atau promosi, memerlukan persetujuan terpisah dari peserta.",
        ]}
      />
    ),
  },
  {
    id: "hki",
    title: "Hak kekayaan intelektual",
    body: (
      <p>
        Soal ujian, kisi-kisi, materi, desain sertifikat, twibbon, logo, dan seluruh konten platform adalah milik
        panitia atau pemberi lisensinya. Konten tersebut hanya boleh digunakan untuk keperluan pribadi selama
        mengikuti event dan tidak boleh disalin, disebarkan, atau dijual tanpa izin tertulis panitia.
      </p>
    ),
  },
  {
    id: "loyalti",
    title: "Poin loyalti dan merchandise",
    body: (
      <p>
        Poin loyalti dan penukaran merchandise mengikuti ketentuan program yang berlaku saat itu. Poin tidak dapat
        ditukar dengan uang tunai dan dapat disesuaikan panitia bila terjadi kesalahan pencatatan atau penyalahgunaan.
      </p>
    ),
  },
  {
    id: "tanggung-jawab",
    title: "Batasan tanggung jawab",
    body: (
      <p>
        Panitia berupaya menjaga platform tetap tersedia dan aman, tetapi tidak menjamin layanan bebas gangguan.
        Panitia dapat mengubah jadwal, menunda, atau membatalkan event karena keadaan di luar kendali (misalnya
        gangguan layanan pihak ketiga, bencana, atau kebijakan pemerintah) dan akan menginformasikannya melalui
        pengumuman atau notifikasi di platform.
      </p>
    ),
  },
  {
    id: "perubahan",
    title: "Perubahan ketentuan",
    body: (
      <p>
        Syarat &amp; Ketentuan ini dapat diperbarui sewaktu-waktu. Perubahan penting akan diumumkan melalui platform.
        Dengan tetap menggunakan platform setelah perubahan berlaku, kamu dianggap menyetujui versi terbaru.
      </p>
    ),
  },
  {
    id: "hukum",
    title: "Hukum yang berlaku",
    body: (
      <p>
        Ketentuan ini tunduk pada hukum Republik Indonesia. Perselisihan diupayakan diselesaikan secara musyawarah
        terlebih dahulu; bila tidak tercapai, diselesaikan melalui <Ph>[forum/domisili penyelesaian sengketa]</Ph>.
      </p>
    ),
  },
  {
    id: "kontak",
    title: "Kontak",
    body: (
      <p>
        Pertanyaan mengenai Syarat &amp; Ketentuan ini dapat disampaikan melalui <ContactLink /> atau email{" "}
        <Ph>[Email resmi panitia]</Ph>. Penyelenggara: <Ph>[Nama penyelenggara]</Ph>, <Ph>[Alamat penyelenggara]</Ph>.
      </p>
    ),
  },
];

// Halaman publik (tanpa login).
export default function SyaratKetentuanPage() {
  return (
    <LegalPage
      icon="clipboard"
      title="Syarat & Ketentuan"
      intro={
        <p>
          Halaman ini mengatur penggunaan platform Aksara Champion: akun, pendaftaran event, pembayaran, ujian online,
          hasil, dan sertifikat. Bacalah bersama {privacyLink} yang menjelaskan cara kami mengelola data pribadimu.
        </p>
      }
      sections={sections}
    />
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, LegalPage, List, Ph, type LegalSection } from "@/components/legal/legal-page";
import { LEGAL_PATHS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Kebijakan Privasi",
  description: "Cara Aksara Champion mengumpulkan, menggunakan, dan melindungi data pribadi peserta.",
  alternates: { canonical: LEGAL_PATHS.privacy },
};

const termsLink = (
  <Link href={LEGAL_PATHS.terms} className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">
    Syarat &amp; Ketentuan
  </Link>
);

const sections: LegalSection[] = [
  {
    id: "tentang",
    title: "Tentang kebijakan ini",
    body: (
      <>
        <p>
          Kebijakan Privasi ini menjelaskan data pribadi apa yang dikumpulkan platform Aksara Champion, untuk apa data
          itu dipakai, dengan siapa dibagikan, dan hak yang kamu miliki atas datamu. Pengendali data adalah{" "}
          <Ph>[Nama penyelenggara]</Ph> (&ldquo;panitia&rdquo; atau &ldquo;kami&rdquo;).
        </p>
        <p>
          Kami berupaya memproses data pribadi sesuai peraturan perundang-undangan di Indonesia, termasuk
          Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).
        </p>
      </>
    ),
  },
  {
    id: "data",
    title: "Data yang kami kumpulkan",
    body: (
      <>
        <p><b>Saat membuat akun dan melengkapi profil:</b></p>
        <List
          items={[
            "nama lengkap, email, tanggal lahir, nomor HP/WhatsApp, dan alamat;",
            "jenjang pendidikan, kelas, dan asal sekolah atau kampus; tempat lahir bila diisi;",
            "nama orang tua/wali dan catatan persetujuan wali untuk peserta di bawah umur;",
            "password, yang disimpan dalam bentuk tersandi (hash) sehingga tidak dapat dibaca panitia.",
          ]}
        />
        <p><b>Saat mendaftar event dan membayar:</b></p>
        <List
          items={[
            "jalur dan mata pelajaran yang dipilih;",
            "bukti persyaratan jalur Gratis: username Instagram, tangkapan layar (misalnya bukti follow, komentar, Story, dan share ke grup), serta foto twibbon;",
            "data tagihan dan bukti pembayaran QRIS yang kamu unggah, beserta status verifikasinya.",
          ]}
        />
        <p><b>Saat mengikuti ujian:</b></p>
        <List
          items={[
            "jawaban, waktu mulai dan selesai, serta nilai;",
            "catatan aktivitas ujian untuk mencegah kecurangan: berpindah tab/jendela, keluar dari layar penuh, membuka lebih dari satu tab, percobaan salin/tempel, serta perangkat offline dan tersambung kembali.",
          ]}
        />
        <p><b>Data teknis dan lainnya:</b></p>
        <List
          items={[
            "data sesi login (cookie sesi, alamat IP, dan jenis perangkat/browser) untuk menjaga keamanan akun;",
            "hasil, peringkat, sertifikat, notifikasi, poin loyalti, dan riwayat penukaran merchandise;",
            "catatan audit atas tindakan panitia terhadap data peserta.",
          ]}
        />
      </>
    ),
  },
  {
    id: "tujuan",
    title: "Tujuan penggunaan data",
    body: (
      <List
        items={[
          "membuat dan mengamankan akun, serta memverifikasi identitas peserta;",
          "memproses pendaftaran, meninjau bukti persyaratan, dan memverifikasi pembayaran secara manual;",
          "menyelenggarakan ujian, menjaga kejujuran ujian, menilai, dan menyusun peringkat;",
          "menerbitkan sertifikat dan menyediakan verifikasi keasliannya;",
          "mengirim informasi penting terkait ujian, pembayaran, dan pengumuman melalui platform, email, atau WhatsApp;",
          "mengirim hadiah atau merchandise ke alamat peserta;",
          "menangani pertanyaan, keberatan, dan pengembalian dana;",
          "memenuhi kewajiban hukum dan menyusun laporan statistik penyelenggaraan dalam bentuk agregat.",
        ]}
      />
    ),
  },
  {
    id: "dasar",
    title: "Dasar pemrosesan",
    body: (
      <p>
        Kami memproses data berdasarkan persetujuan yang kamu berikan (dicatat beserta versi kebijakan yang disetujui),
        pelaksanaan perjanjian keikutsertaan event sesuai {termsLink}, kewajiban hukum, dan kepentingan yang sah untuk
        menjaga keamanan platform serta kejujuran kompetisi.
      </p>
    ),
  },
  {
    id: "anak",
    title: "Data peserta di bawah umur",
    body: (
      <>
        <p>
          Banyak peserta Aksara Champion adalah anak. Untuk peserta jenjang SD/MI dan SMP/MTs, platform meminta nama
          orang tua/wali dan mencatat persetujuan wali atas pemrosesan data anak. Peserta di bawah umur pada jenjang lain
          juga wajib mendapat persetujuan orang tua/wali.
        </p>
        <p>
          Orang tua/wali dapat menggunakan hak-hak pada bagian &ldquo;Hak kamu&rdquo; atas nama anak, termasuk menarik
          persetujuan, melalui <ContactLink />.
        </p>
      </>
    ),
  },
  {
    id: "publik",
    title: "Data yang dapat dilihat pihak lain",
    body: (
      <List
        items={[
          <>Halaman publik <Link href="/verifikasi-sertifikat" className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">Verifikasi Sertifikat</Link> menampilkan nama penerima, asal sekolah, event, mata pelajaran, dan status/predikat sertifikat kepada siapa pun yang memiliki kode verifikasinya. Email, WhatsApp, alamat, dan tanggal lahir tidak ditampilkan.</>,
          "Nama, asal sekolah, nilai, dan peringkat dapat tampil di papan peringkat dan pengumuman hasil.",
          <>Setelah panitia mengumumkan pemenang hadiah, halaman publik <Link href="/pemenang" className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">Pemenang Resmi</Link> menampilkan poster pemenang (nama, asal sekolah, pencapaian) serta papan peringkat mata pelajaran terkait kepada siapa pun tanpa login.</>,
          "Data lain hanya dapat diakses panitia yang berwenang sesuai perannya.",
        ]}
      />
    ),
  },
  {
    id: "berbagi",
    title: "Berbagi data",
    body: (
      <>
        <p>Kami <b>tidak menjual</b> data pribadimu. Data hanya dibagikan kepada:</p>
        <List
          items={[
            <>penyedia layanan yang membantu menjalankan platform, seperti hosting, basis data, dan penyimpanan berkas <Ph>[daftar penyedia layanan]</Ph>, yang hanya memproses data sesuai instruksi kami;</>,
            "layanan pesan (email/WhatsApp) saat kami mengirim informasi kepadamu;",
            <>mitra penyelenggara event, sebatas yang diperlukan <Ph>[sebutkan bila ada, atau hapus]</Ph>;</>,
            "pihak berwenang bila diwajibkan oleh hukum.",
          ]}
        />
      </>
    ),
  },
  {
    id: "keamanan",
    title: "Penyimpanan dan keamanan",
    body: (
      <>
        <List
          items={[
            "Password disimpan tersandi, akses panitia dibatasi sesuai peran, dan tindakan panitia terhadap data peserta tercatat di log audit.",
            "Berkas unggahan (bukti pembayaran, bukti persyaratan, twibbon) disimpan di penyimpanan berkas yang hanya diakses untuk keperluan verifikasi.",
            "Platform memakai koneksi terenkripsi (HTTPS) saat dipublikasikan.",
          ]}
        />
        <p>
          Data akun disimpan selama akun aktif. Bukti persyaratan dan bukti pembayaran disimpan{" "}
          <Ph>[jangka waktu retensi bukti unggahan]</Ph>. Catatan pembayaran disimpan sesuai kewajiban hukum yang
          berlaku. Data sertifikat (nama, sekolah, event, nomor dan kode verifikasi) disimpan{" "}
          <Ph>[jangka waktu retensi sertifikat]</Ph> agar keaslian sertifikat tetap dapat diperiksa. Catatan aktivitas
          ujian disimpan <Ph>[jangka waktu retensi log ujian]</Ph>.
        </p>
        <p>
          Bila terjadi kegagalan pelindungan data pribadi, kami akan memberi tahu peserta yang terdampak dan pihak
          berwenang sesuai ketentuan UU PDP.
        </p>
      </>
    ),
  },
  {
    id: "hak",
    title: "Hak kamu",
    body: (
      <>
        <p>Sesuai UU PDP, kamu (atau orang tua/wali untuk peserta di bawah umur) berhak untuk:</p>
        <List
          items={[
            "mendapat informasi tentang pemrosesan datamu;",
            "mengakses dan memperoleh salinan datamu;",
            "memperbaiki data yang keliru (sebagian besar dapat dilakukan sendiri di halaman Profil);",
            "meminta penghapusan data atau menarik persetujuan, dengan catatan sebagian data mungkin tetap disimpan bila diwajibkan hukum atau diperlukan untuk verifikasi sertifikat yang sudah terbit;",
            "mengajukan keberatan atas pemrosesan tertentu.",
          ]}
        />
        <p>
          Ajukan permintaan melalui <ContactLink /> menggunakan nomor atau email yang terdaftar di akunmu. Kami akan
          menanggapi dalam <Ph>[jangka waktu tanggapan, sesuaikan dengan UU PDP]</Ph>.
        </p>
      </>
    ),
  },
  {
    id: "cookie",
    title: "Cookie dan penyimpanan di perangkat",
    body: (
      <p>
        Kami memakai cookie sesi untuk menjaga kamu tetap masuk, serta penyimpanan lokal browser untuk preferensi
        (misalnya tema dan bahasa), menyimpan sementara jawaban ujian yang belum terkirim, dan menyimpan draf bukti
        pendaftaran (misalnya twibbon) sebelum dikirim. Kami tidak memakai cookie iklan.{" "}
        <Ph>[Perbarui bila menambahkan analitik atau layanan pihak ketiga]</Ph>
      </p>
    ),
  },
  {
    id: "perubahan",
    title: "Perubahan kebijakan",
    body: (
      <p>
        Kebijakan ini dapat diperbarui. Versi kebijakan yang kamu setujui dicatat di akunmu dan dapat dilihat di
        halaman Pengaturan. Perubahan penting akan diumumkan melalui platform dan, bila diperlukan, kami akan meminta
        persetujuan ulang.
      </p>
    ),
  },
  {
    id: "kontak",
    title: "Kontak",
    body: (
      <p>
        Pertanyaan atau permintaan terkait data pribadi dapat disampaikan melalui <ContactLink /> atau email{" "}
        <Ph>[Email resmi panitia/petugas pelindungan data]</Ph>. Penyelenggara: <Ph>[Nama penyelenggara]</Ph>,{" "}
        <Ph>[Alamat penyelenggara]</Ph>.
      </p>
    ),
  },
];

// Halaman publik (tanpa login).
export default function KebijakanPrivasiPage() {
  return (
    <LegalPage
      icon="shield"
      title="Kebijakan Privasi"
      intro={
        <p>
          Kami menghargai privasimu. Ringkasnya: data dipakai untuk menjalankan kompetisi (pendaftaran, pembayaran,
          ujian, peringkat, dan sertifikat), tidak dijual, dan kamu dapat meminta salinan, perbaikan, atau penghapusan
          data kapan saja melalui panitia.
        </p>
      }
      sections={sections}
    />
  );
}

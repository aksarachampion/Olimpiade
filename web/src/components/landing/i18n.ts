import type { IconName } from "@/components/ui/icon";

export type Lang = "id" | "en";

type Item = { icon: IconName; title: string; text: string };
type Faq = { q: string; a: string };
type Testimonial = { name: string; role: string; quote: string };

/** Tabel perbandingan jalur: true = termasuk, false = tidak, string = keterangan. */
export type Compare = { title: string; sub: string; feature: string; vip: string; free: string; rows: { label: string; vip: boolean | string; free: boolean | string }[] };

export type LandingDict = {
  nav: { about: string; features: string; levels: string; steps: string; faq: string; login: string; register: string; menu: string; close: string; langLabel: string };
  hero: { badge: string; line1: string; line2: string; accent: string; sub: string; ctaPrimary: string; ctaSecondary: string; pokes: string[] };
  phone: { title: string; next: string; ready: string; previewOnly: string; subjects: { id: string; label: string; icon: "leaf" | "flask" | "atom" | "calculator" }[] };
  stats: { value: number; suffix?: string; label: string }[];
  /** Teks untuk ilustrasi mini-UI (mockup), bukan data asli. */
  visual: {
    rank: string; rankValue: string; certReady: string; certSub: string; points: string; pointsSub: string; examIn: string;
    levelsFor: string; leaderboard: string; you: string; certTitle: string; certEvent: string; question: string; timeLeft: string;
    vip: string; vipSub: string; chatUser: string; chatAdmin: string; online: string; onlineSub: string;
  };
  marquee: string[];
  announce: { lead: string; close: string; items: { label: string; href: string }[] };
  about: { kicker: string; title: string; body: string; points: Item[]; aksa: string };
  features: { kicker: string; title: string; sub: string; items: Item[]; compare: Compare };
  levels: { kicker: string; title: string; sub: string; items: { tag: string; title: string; text: string }[] };
  steps: { kicker: string; title: string; sub: string; items: { title: string; text: string }[]; cta: string; aksa: string };
  testimonials: { kicker: string; title: string; prev: string; next: string; items: Testimonial[] };
  faq: { kicker: string; title: string; sub: string; contact: string; items: Faq[]; aksa: string; aha: string };
  cta: { title: string; sub: string; primary: string; secondary: string };
  footer: { blurb: string; explore: string; account: string; help: string; contactAdmin: string; winners: string; verify: string; terms: string; privacy: string; rights: string };
};

/*
 * Testimoni di bawah adalah CONTOH / PLACEHOLDER. Ganti dengan testimoni asli
 * (dengan izin peserta) sebelum dirilis ke publik.
 */
const id: LandingDict = {
  nav: { about: "Tentang", features: "Keunggulan", levels: "Jenjang", steps: "Cara Ikut", faq: "FAQ", login: "Masuk", register: "Daftar", menu: "Buka menu", close: "Tutup menu", langLabel: "Ganti bahasa" },
  hero: {
    badge: "Olimpiade Nasional Online",
    line1: "Raih prestasi,",
    line2: "Bersama,",
    accent: "Aksara Champion!",
    sub: "Wadah kompetisi akademik berskala nasional untuk SD/MI, SMP/MTs, SMA/MA, dan Perguruan Tinggi dari seluruh Indonesia.",
    ctaPrimary: "Daftar Sekarang",
    ctaSecondary: "Kenali Aksara",
    pokes: ["Semangat, Champion!", "Kamu pasti bisa!", "Yuk, ikut kompetisi!", "Hehe, geli!"],
  },
  phone: {
    title: "Pilih Mapel Favoritmu",
    next: "Lanjutkan",
    ready: "Pratinjau siap",
    previewOnly: "Pratinjau saja",
    subjects: [
      { id: "biologi", label: "Biologi", icon: "leaf" },
      { id: "kimia", label: "Kimia", icon: "flask" },
      { id: "fisika", label: "Fisika", icon: "atom" },
      { id: "matematika", label: "Matematika", icon: "calculator" },
    ],
  },
  stats: [
    { value: 4, label: "Jenjang pendidikan" },
    { value: 33, label: "Mapel olimpiade" },
    { value: 100, suffix: "%", label: "Ujian online" },
    { value: 1, label: "Akun untuk semua event" },
  ],
  visual: {
    rank: "Peringkat", rankValue: "#3 Nasional", certReady: "Sertifikat siap", certSub: "Unduh PDF", points: "+120 poin", pointsSub: "Poin loyalti", examIn: "Ujian dimulai",
    levelsFor: "Untuk", leaderboard: "Leaderboard", you: "Kamu", certTitle: "Sertifikat Penghargaan", certEvent: "Olimpiade Matematika · SMA", question: "Soal 12 dari 30", timeLeft: "Sisa waktu",
    vip: "Kartu VIP", vipSub: "Aktif instan", chatUser: "Halo admin, cara bayar VIP gimana?", chatAdmin: "Halo! Bisa lewat menu Pembayaran ya 🙌", online: "100% online", onlineSub: "Ikut dari rumah",
  },
  announce: {
    lead: "Mau mulai dari mana? Saya ingin...",
    close: "Tutup pengumuman",
    items: [
      { label: "Daftar olimpiade", href: "/register" },
      { label: "Lihat jenjang", href: "#jenjang" },
      { label: "Tahu cara ikut", href: "#cara-ikut" },
      { label: "Kenapa Aksara", href: "#keunggulan" },
    ],
  },
  marquee: ["Matematika", "Fisika", "Biologi", "Kimia", "SD/MI", "SMP/MTs", "SMA/MA", "Perguruan Tinggi", "Sertifikat Digital", "Leaderboard Nasional"],
  about: {
    kicker: "Tentang kami",
    title: "Apa itu Aksara Champion?",
    aksa: "Hmm… Aksara Champion itu apa, ya?",
    body: "Aksara Champion adalah platform olimpiade akademik online berskala nasional. Kami ingin setiap pelajar di Indonesia, dari kota besar sampai daerah, punya kesempatan yang sama untuk berlomba, mengukur kemampuan, dan mendapat pengakuan atas prestasinya. Cukup dari rumah.",
    points: [
      { icon: "flag", title: "Kesempatan yang merata", text: "Ikut dari mana saja tanpa harus datang ke lokasi lomba." },
      { icon: "shield", title: "Adil dan transparan", text: "Ujian terjadwal, penilaian jelas, dan peringkat terbuka." },
      { icon: "medal", title: "Prestasi yang diakui", text: "Sertifikat digital yang bisa kamu pakai untuk portofolio." },
    ],
  },
  features: {
    kicker: "Keunggulan",
    title: "Semua yang kamu butuhkan untuk berlaga.",
    sub: "Dari pendaftaran sampai sertifikat, semuanya ada di satu dashboard.",
    items: [
      { icon: "calendar", title: "Ujian online terjadwal", text: "Pilih event dan mapel, lalu kerjakan ujian sesuai jadwal dari perangkatmu." },
      { icon: "star", title: "Leaderboard & poin loyalti", text: "Pantau peringkatmu dan kumpulkan poin dari setiap event yang kamu ikuti." },
      { icon: "medal", title: "Sertifikat digital", text: "Peserta VIP mengunduh e-sertifikat & e-piagam dalam PDF begitu hasil diumumkan." },
      { icon: "book", title: "Buku panduan & kisi-kisi", text: "Aturan lomba bisa dibaca sebelum mendaftar. Kisi-kisi per mapel untuk peserta pertama (kuota terbatas), Gratis maupun VIP." },
      { icon: "card", title: "Jalur gratis & VIP", text: "Ikut lewat jalur Gratis dengan menyelesaikan syarat, atau pilih VIP tanpa syarat. Keduanya sudah termasuk 5 mapel." },
      { icon: "chat", title: "Admin siap membantu", text: "Ada kendala? Hubungi panitia langsung lewat WhatsApp." },
    ],
    compare: {
      title: "VIP vs Gratis",
      sub: "Bandingkan keuntungan tiap jalur sebelum mendaftar.",
      feature: "Keuntungan",
      vip: "VIP",
      free: "Gratis",
      rows: [
        { label: "Upload persyaratan", vip: "Tidak perlu", free: "Wajib" },
        { label: "E-Sertifikat & E-Piagam", vip: true, free: false },
        { label: "Pembahasan soal", vip: true, free: false },
        { label: "Poin loyalti", vip: "+5 poin", free: false },
      ],
    },
  },
  levels: {
    kicker: "Untuk siapa",
    title: "Satu panggung, empat jenjang.",
    sub: "Soal disusun sesuai jenjang, jadi kamu bersaing dengan teman seangkatan.",
    items: [
      { tag: "SD/MI", title: "Sekolah Dasar", text: "Kenalkan serunya kompetisi sejak dini." },
      { tag: "SMP/MTs", title: "Sekolah Menengah Pertama", text: "Asah nalar dan bangun kepercayaan diri." },
      { tag: "SMA/MA", title: "Sekolah Menengah Atas", text: "Tambah portofolio untuk masuk kampus impian." },
      { tag: "PT", title: "Perguruan Tinggi", text: "Uji kemampuan di tingkat mahasiswa." },
    ],
  },
  steps: {
    aksa: "Ikuti langkahnya, gampang kok!",
    kicker: "Cara ikut",
    title: "Empat langkah menuju podium.",
    sub: "Prosesnya singkat dan semuanya online.",
    items: [
      { title: "Buat akun", text: "Daftar dengan email dan lengkapi profilmu." },
      { title: "Pilih event & mapel", text: "Baca buku panduan, lalu pilih jalur gratis atau VIP." },
      { title: "Ikuti ujian", text: "Kerjakan ujian online sesuai jadwal yang tertera." },
      { title: "Lihat hasil", text: "Cek peringkat dan unduh sertifikatmu." },
    ],
    cta: "Mulai sekarang",
  },
  testimonials: {
    kicker: "Cerita peserta",
    title: "Bukan sekadar lomba. Ini latihan cara berpikir.",
    prev: "Sebelumnya",
    next: "Berikutnya",
    items: [
      { name: "Nadia Putri", role: "Peserta Matematika · SMA", quote: "Soal-soalnya bikin aku terbiasa membedah masalah pelan-pelan, bukan sekadar menghafal rumus." },
      { name: "Raka Pratama", role: "Peserta Fisika · SMA", quote: "Leaderboard-nya bikin semangat latihan, karena progres dari event ke event kelihatan jelas." },
      { name: "Salsabila Nur", role: "Peserta Biologi · SMP", quote: "Bisa ikut dari rumah tapi tetap terasa serius. Sertifikatnya langsung kupakai untuk portofolio." },
      { name: "Dimas Aditya", role: "Peserta Kimia · Perguruan Tinggi", quote: "Soalnya menuntut logika, bukan hafalan. Relevan juga untuk praktikum di kampus." },
      { name: "Aisyah Rahma", role: "Orang tua peserta · SD", quote: "Alurnya mudah diikuti. Setelah ikut sekali, anak saya sendiri yang minta ikut lagi." },
    ],
  },
  faq: {
    kicker: "FAQ",
    title: "Ada pertanyaan?",
    sub: "Mungkin jawabannya sudah ada di sini. Kalau belum, tanya langsung ke admin.",
    contact: "Hubungi admin",
    aksa: "Aksa mau tanya! Kamu juga penasaran?",
    aha: "Aha! Sekarang paham, kan?",
    items: [
      { q: "Siapa saja yang boleh ikut?", a: "Pelajar SD/MI, SMP/MTs, SMA/MA, dan mahasiswa perguruan tinggi dari seluruh Indonesia." },
      { q: "Apakah ujiannya sepenuhnya online?", a: "Ya. Kamu cukup punya perangkat dengan browser dan koneksi internet yang stabil." },
      { q: "Apakah ada biaya?", a: "Tersedia jalur gratis dan jalur VIP. Detail biaya tiap event bisa dilihat di halaman event setelah masuk." },
      { q: "Kapan sertifikat bisa diunduh?", a: "Setelah hasil diumumkan, sertifikat PDF tersedia di menu Sertifikat pada dashboard." },
    ],
  },
  cta: { title: "Siap jadi juara berikutnya?", sub: "Buat akun sekarang dan ikuti event olimpiade terdekat.", primary: "Daftar Sekarang", secondary: "Masuk ke Akun" },
  footer: { blurb: "Platform olimpiade akademik online untuk pelajar dan mahasiswa di seluruh Indonesia.", explore: "Jelajahi", account: "Akun", help: "Bantuan", contactAdmin: "WhatsApp admin", winners: "Pemenang resmi", verify: "Verifikasi sertifikat", terms: "Syarat & Ketentuan", privacy: "Kebijakan Privasi", rights: "Hak cipta dilindungi." },
};

const en: LandingDict = {
  nav: { about: "About", features: "Features", levels: "Levels", steps: "How it works", faq: "FAQ", login: "Log in", register: "Sign up", menu: "Open menu", close: "Close menu", langLabel: "Change language" },
  hero: {
    badge: "National Online Olympiad",
    line1: "Achieve More,",
    line2: "Together with",
    accent: "Aksara Champion.",
    sub: "A nationwide academic competition for elementary, junior high, senior high, and university students across Indonesia.",
    ctaPrimary: "Sign Up Now",
    ctaSecondary: "Learn More",
    pokes: ["Go, Champion!", "You can do it!", "Join a competition!", "Hehe, that tickles!"],
  },
  phone: {
    title: "Pick Your Favorite Subject",
    next: "Continue",
    ready: "Preview ready",
    previewOnly: "Preview only",
    subjects: [
      { id: "biologi", label: "Biology", icon: "leaf" },
      { id: "kimia", label: "Chemistry", icon: "flask" },
      { id: "fisika", label: "Physics", icon: "atom" },
      { id: "matematika", label: "Mathematics", icon: "calculator" },
    ],
  },
  stats: [
    { value: 4, label: "Education levels" },
    { value: 33, label: "Olympiad subjects" },
    { value: 100, suffix: "%", label: "Online exams" },
    { value: 1, label: "Account for every event" },
  ],
  visual: {
    rank: "Rank", rankValue: "#3 Nationwide", certReady: "Certificate ready", certSub: "Download PDF", points: "+120 points", pointsSub: "Loyalty points", examIn: "Exam starts in",
    levelsFor: "For", leaderboard: "Leaderboard", you: "You", certTitle: "Certificate of Achievement", certEvent: "Mathematics Olympiad · Senior High", question: "Question 12 of 30", timeLeft: "Time left",
    vip: "VIP Card", vipSub: "Instant activation", chatUser: "Hi admin, how do I pay for VIP?", chatAdmin: "Hi! Use the Payments menu 🙌", online: "100% online", onlineSub: "Join from home",
  },
  announce: {
    lead: "Where would you like to start? I want to...",
    close: "Close announcement",
    items: [
      { label: "Join the olympiad", href: "/register" },
      { label: "See the levels", href: "#jenjang" },
      { label: "Learn how it works", href: "#cara-ikut" },
      { label: "Why Aksara", href: "#keunggulan" },
    ],
  },
  marquee: ["Mathematics", "Physics", "Biology", "Chemistry", "Elementary", "Junior High", "Senior High", "University", "Digital Certificates", "National Leaderboard"],
  about: {
    kicker: "About us",
    title: "What is Aksara Champion?",
    aksa: "Hmm… what is Aksara Champion, anyway?",
    body: "Aksara Champion is a nationwide online academic olympiad platform. We want every student in Indonesia, from big cities to remote regions, to have the same chance to compete, measure their skills, and be recognized for their achievements. All from home.",
    points: [
      { icon: "flag", title: "Equal opportunity", text: "Join from anywhere without traveling to a venue." },
      { icon: "shield", title: "Fair and transparent", text: "Scheduled exams, clear scoring, and open rankings." },
      { icon: "medal", title: "Recognized achievement", text: "Digital certificates you can add to your portfolio." },
    ],
  },
  features: {
    kicker: "Features",
    title: "Everything you need to compete.",
    sub: "From registration to certificate, all in one dashboard.",
    items: [
      { icon: "calendar", title: "Scheduled online exams", text: "Pick an event and subject, then take the exam on schedule from your own device." },
      { icon: "star", title: "Leaderboard & loyalty points", text: "Track your rank and earn points from every event you join." },
      { icon: "medal", title: "Digital certificates", text: "VIP participants download their e-certificate & e-award as PDF as soon as results are announced." },
      { icon: "book", title: "Guidebook & syllabus", text: "Read the rules before you register. Per-subject syllabus for the first registrants (limited quota), Free or VIP." },
      { icon: "card", title: "Free & VIP tracks", text: "Join the Free track by completing the requirements, or go VIP with no requirements. Both include 5 subjects." },
      { icon: "chat", title: "Admins ready to help", text: "Stuck? Reach the committee directly on WhatsApp." },
    ],
    compare: {
      title: "VIP vs Free",
      sub: "Compare what each track includes before you register.",
      feature: "Benefit",
      vip: "VIP",
      free: "Free",
      rows: [
        { label: "Upload requirements", vip: "Not needed", free: "Required" },
        { label: "E-Certificate & E-Award", vip: true, free: false },
        { label: "Answer explanations", vip: true, free: false },
        { label: "Loyalty points", vip: "+5 points", free: false },
      ],
    },
  },
  levels: {
    kicker: "Who it's for",
    title: "One stage, four levels.",
    sub: "Questions are set per level, so you compete with peers your age.",
    items: [
      { tag: "SD/MI", title: "Elementary School", text: "Discover the fun of competing early on." },
      { tag: "SMP/MTs", title: "Junior High School", text: "Sharpen reasoning and build confidence." },
      { tag: "SMA/MA", title: "Senior High School", text: "Strengthen your portfolio for university." },
      { tag: "PT", title: "University", text: "Test your skills at the college level." },
    ],
  },
  steps: {
    aksa: "Follow the steps, it is easy!",
    kicker: "How it works",
    title: "Four steps to the podium.",
    sub: "Short, simple, and fully online.",
    items: [
      { title: "Create an account", text: "Sign up with your email and complete your profile." },
      { title: "Pick event & subject", text: "Read the guidebook, then choose the free or VIP track." },
      { title: "Take the exam", text: "Complete the online exam on the listed schedule." },
      { title: "See your results", text: "Check your rank and download your certificate." },
    ],
    cta: "Get started",
  },
  testimonials: {
    kicker: "Student stories",
    title: "More than a contest. It trains how you think.",
    prev: "Previous",
    next: "Next",
    items: [
      { name: "Nadia Putri", role: "Mathematics · Senior High", quote: "The problems taught me to break things down slowly instead of just memorizing formulas." },
      { name: "Raka Pratama", role: "Physics · Senior High", quote: "The leaderboard keeps me practicing, because my progress from event to event is clear." },
      { name: "Salsabila Nur", role: "Biology · Junior High", quote: "I joined from home and it still felt serious. I used the certificate for my portfolio right away." },
      { name: "Dimas Aditya", role: "Chemistry · University", quote: "The questions test logic, not memory. It even helps in my lab work on campus." },
      { name: "Aisyah Rahma", role: "Parent · Elementary", quote: "The flow is easy to follow. After one event, my child asked to join the next one." },
    ],
  },
  faq: {
    kicker: "FAQ",
    title: "Got a question?",
    sub: "Your answer may already be here. If not, ask our admin directly.",
    contact: "Contact admin",
    aksa: "Aksa has a question! Curious too?",
    aha: "Aha! Makes sense now, right?",
    items: [
      { q: "Who can join?", a: "Elementary, junior high, senior high, and university students from all over Indonesia." },
      { q: "Is the exam fully online?", a: "Yes. You only need a device with a browser and a stable internet connection." },
      { q: "Is there a fee?", a: "There are free and VIP tracks. Fees for each event are shown on the event page after you log in." },
      { q: "When can I download my certificate?", a: "Once results are announced, your PDF certificate appears in the Certificates menu of your dashboard." },
    ],
  },
  cta: { title: "Ready to be the next champion?", sub: "Create your account and join the next olympiad event.", primary: "Sign Up Now", secondary: "Log In" },
  footer: { blurb: "An online academic olympiad platform for students across Indonesia.", explore: "Explore", account: "Account", help: "Help", contactAdmin: "Admin WhatsApp", winners: "Official winners", verify: "Verify certificate", terms: "Terms & Conditions", privacy: "Privacy Policy", rights: "All rights reserved." },
};

export const dictionaries: Record<Lang, LandingDict> = { id, en };

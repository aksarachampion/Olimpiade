import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";

export const metadata: Metadata = {
  // absolute: tanpa template "%s · Aksara Champion" agar nama tidak muncul dua kali.
  title: { absolute: "Aksara Champion — Olimpiade Nasional Online" },
  alternates: { canonical: "/" },
  description:
    "Wadah kompetisi akademik berskala nasional untuk SD/MI, SMP/MTs, SMA/MA, dan Perguruan Tinggi dari seluruh Indonesia.",
};

export default function Home() {
  return <LandingPage />;
}

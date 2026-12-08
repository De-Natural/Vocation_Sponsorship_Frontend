import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MarketingShell, Prose } from "@/components/layout/MarketingShell";
import { Button } from "@/components/ui/Button";
import logo from "@/assest/images/diocese-logo.jpg";

export const metadata: Metadata = {
  title: "About the Diocese — Vocation Sponsorship Platform",
  description:
    "The Diocese of Nsukka is a Roman Catholic diocese in Enugu State, Nigeria, established on November 19, 1990, by Pope John Paul II.",
};

export default function AboutPage() {
  return (
    <MarketingShell
      eyebrow="About the Diocese"
      title="The Diocese of Nsukka"
      intro="One Flock, One Shepherd"
    >
      <Prose>
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="flex h-32 w-24 items-center justify-center overflow-hidden rounded-card bg-white p-2 shadow-card">
            <Image src={logo} alt="Catholic Diocese of Nsukka crest" width={80} height={114} className="h-full w-full object-contain" />
          </span>
        </div>

        <p>
          The Diocese of Nsukka (Latin: <em>Dioecesis Nsukkana</em>) is a Roman Catholic diocese in Enugu State,
          Nigeria, established on November 19, 1990, by Pope John Paul II after being carved out of the Diocese of
          Enugu. It is a suffragan diocese in the ecclesiastical province of the Archdiocese of Onitsha and has its
          seat at Saint Theresa Cathedral in Nsukka.
        </p>

        <div className="flex flex-wrap gap-3 border-t border-inputborder/50 pt-8">
          <Link href="/mission">
            <Button variant="primary">Read our Mission</Button>
          </Link>
          <Link href="/students">
            <Button variant="secondary">Support a Vocation</Button>
          </Link>
        </div>
      </Prose>
    </MarketingShell>
  );
}

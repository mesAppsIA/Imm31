import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { addMonths, formatMonth } from "@/lib/format";

/** Navigation mois précédent / suivant via ?mois=YYYY-MM */
export function MonthNav({ base, month, extra = "" }: { base: string; month: string; extra?: string }) {
  const href = (n: number) => `${base}?mois=${addMonths(month, n).slice(0, 7)}${extra}`;
  return (
    <>
      <Link href={href(-1)} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Mois précédent">
        <ChevronLeft />
      </Link>
      <span className="flex h-9 items-center rounded-lg border bg-card px-3 text-sm font-medium capitalize">{formatMonth(month)}</span>
      <Link href={href(1)} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Mois suivant">
        <ChevronRight />
      </Link>
    </>
  );
}

export function parseMonth(q: string | undefined, fallback: string): string {
  return q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? `${q}-01` : fallback;
}

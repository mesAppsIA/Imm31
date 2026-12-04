"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CalendarRange,
  FolderCog,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PiggyBank,
  Receipt,
  Repeat,
  Settings,
  ShoppingCart,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Item {
  href: string;
  label: string;
  short?: string;
  icon: React.ReactNode;
}

/** Menu principal : les gestes du quotidien */
const SETTINGS: Item = { href: "/admin/reglages", label: "Réglages", icon: <Settings /> };
export const MAIN: Item[] = [
  { href: "/admin", label: "Tableau de bord", short: "Accueil", icon: <LayoutDashboard /> },
  { href: "/admin/appartements", label: "Appartements", short: "Apparts", icon: <Building2 /> },
  { href: "/admin/depenses", label: "Dépenses", icon: <ShoppingCart /> },
  { href: "/admin/caisse", label: "Caisse", icon: <Wallet /> },
  SETTINGS,
];
/** Le reste, regroupé sous « Plus » sur mobile */
export const MORE: Item[] = [
  { href: "/admin/impayes", label: "Impayés", icon: <AlertTriangle /> },
  { href: "/admin/paiements", label: "Paiements", icon: <Receipt /> },
  { href: "/admin/cotisations", label: "Cotisations par mois", icon: <CalendarRange /> },
  { href: "/admin/recurrentes", label: "Dépenses récurrentes", icon: <Repeat /> },
  { href: "/admin/budgets", label: "Budgets", icon: <PiggyBank /> },
  { href: "/admin/categories", label: "Catégories", icon: <FolderCog /> },
  { href: "/admin/compte", label: "Mon compte", icon: <KeyRound /> },
];

const isActive = (pathname: string, href: string) => (href === "/admin" ? pathname === href : pathname.startsWith(href));

export function SideNav() {
  const pathname = usePathname();
  const link = (n: Item) => (
    <Link
      key={n.href}
      href={n.href}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4",
        isActive(pathname, n.href) && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
      )}
    >
      {n.icon}
      {n.label}
    </Link>
  );
  return (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
      {MAIN.map(link)}
      <p className="mt-4 px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Plus</p>
      {MORE.map(link)}
    </nav>
  );
}

export function BottomNav({ signOut }: { signOut: () => Promise<void> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const moreActive = MORE.some((n) => isActive(pathname, n.href));
  const tab = (n: Item) => (
    <Link
      key={n.href}
      href={n.href}
      onClick={() => setOpen(false)}
      className={cn(
        "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground [&_svg]:size-5",
        isActive(pathname, n.href) && !open && "text-primary",
      )}
    >
      {n.icon}
      {n.short ?? n.label}
    </Link>
  );
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setOpen(false)}>
          <div
            className="absolute inset-x-0 bottom-16 rounded-t-2xl border-t bg-card p-3 pb-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <ul className="grid grid-cols-2 gap-1">
              {[SETTINGS, ...MORE].map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-3 text-sm font-medium [&_svg]:size-4",
                      isActive(pathname, n.href) ? "bg-primary text-primary-foreground" : "hover:bg-accent",
                    )}
                  >
                    {n.icon}
                    {n.label}
                  </Link>
                </li>
              ))}
              <li>
                <form action={signOut}>
                  <button type="submit" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-3 text-sm font-medium text-danger hover:bg-accent [&_svg]:size-4">
                    <LogOut /> Se déconnecter
                  </button>
                </form>
              </li>
            </ul>
          </div>
        </div>
      )}
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-50 flex border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {MAIN.slice(0, 4).map(tab)}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground [&_svg]:size-5",
            (open || moreActive || isActive(pathname, "/admin/reglages")) && "text-primary",
          )}
        >
          {open ? <X /> : <Menu />}
          Menu
        </button>
      </nav>
    </>
  );
}

import { AlertTriangle, Building2, CalendarRange, FolderCog, KeyRound, LayoutDashboard, LogOut, PiggyBank, Receipt, Repeat, ShoppingCart, Tags, Wallet } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/domains/auth/session";
import { signOut } from "@/domains/auth/actions";
import { NavLink } from "./nav-link";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Tableau de bord", icon: <LayoutDashboard /> },
  { href: "/admin/appartements", label: "Appartements", icon: <Building2 /> },
  { href: "/admin/cotisations", label: "Cotisations", icon: <CalendarRange /> },
  { href: "/admin/paiements", label: "Paiements", icon: <Receipt /> },
  { href: "/admin/impayes", label: "Impayés", icon: <AlertTriangle /> },
  { href: "/admin/depenses", label: "Dépenses", icon: <ShoppingCart /> },
  { href: "/admin/recurrentes", label: "Récurrentes", icon: <Repeat /> },
  { href: "/admin/caisse", label: "Caisse", icon: <Wallet /> },
  { href: "/admin/budgets", label: "Budgets", icon: <PiggyBank /> },
  { href: "/admin/categories", label: "Catégories", icon: <FolderCog /> },
  { href: "/admin/tarifs", label: "Tarifs", icon: <Tags /> },
  { href: "/admin/compte", label: "Mon compte", icon: <KeyRound /> },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdmin();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 z-20 flex items-center gap-3 border-b bg-card/90 px-4 py-3 backdrop-blur md:h-dvh md:flex-col md:items-stretch md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="flex items-center gap-3 md:px-2 md:pb-6">
          <BrandMark />
          <div className="leading-tight">
            <p className="text-sm font-semibold">IMMEUBLE 31</p>
            <p className="text-xs text-muted-foreground">Syndic</p>
          </div>
        </div>
        <nav className="flex flex-1 gap-1 overflow-x-auto md:flex-col">
          {NAV.map((n) => (
            <NavLink key={n.href} href={n.href} icon={n.icon}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <form action={signOut} className="md:border-t md:pt-3">
          <p className="hidden truncate px-2 pb-2 text-xs text-muted-foreground md:block">{user.email}</p>
          <Button variant="ghost" size="sm" className="w-full justify-start" type="submit" aria-label="Se déconnecter">
            <LogOut />
            <span className="hidden md:inline">Se déconnecter</span>
          </Button>
        </form>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  );
}


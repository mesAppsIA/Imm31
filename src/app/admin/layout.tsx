import { LogOut } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/domains/auth/session";
import { signOut } from "@/domains/auth/actions";
import { BottomNav, SideNav } from "./nav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdmin();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
      {/* Mobile : en-tête simple + barre de navigation en bas */}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-card/90 px-4 py-3 backdrop-blur md:hidden">
        <BrandMark />
        <p className="text-sm font-semibold">IMMEUBLE 31</p>
      </header>
      {/* Ordinateur : barre latérale */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card px-3 py-5 md:flex">
        <div className="flex items-center gap-3 px-2 pb-6">
          <BrandMark />
          <div className="leading-tight">
            <p className="text-sm font-semibold">IMMEUBLE 31</p>
            <p className="text-xs text-muted-foreground">Syndic</p>
          </div>
        </div>
        <SideNav />
        <form action={signOut} className="border-t pt-3">
          <p className="truncate px-2 pb-2 text-xs text-muted-foreground">{user.email}</p>
          <Button variant="ghost" size="sm" className="w-full justify-start" type="submit">
            <LogOut /> Se déconnecter
          </Button>
        </form>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-28 md:px-8 md:py-8">{children}</main>
      <BottomNav signOut={signOut} />
    </div>
  );
}

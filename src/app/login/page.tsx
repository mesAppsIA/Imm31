import type { Metadata } from "next";
import { BrandMark } from "@/components/brand";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center bg-gradient-to-b from-background to-secondary px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <BrandMark className="size-12 text-base" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">IMMEUBLE 31</h1>
            <p className="text-sm text-muted-foreground">Espace syndic</p>
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <LoginForm initialError={e === "forbidden" ? "Ce compte n'a pas accès à l'espace syndic." : undefined} />
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Copropriétaire ? Utilisez le lien personnel transmis par le syndic.
        </p>
      </div>
    </main>
  );
}

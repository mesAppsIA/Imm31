import { redirect } from "next/navigation";
import { isAdmin, usingDevPassword } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  return (
    <main className="center-page">
      <div className="card login-card">
        <div className="brand-mark">31</div>
        <h1>Syndic Immeuble 31</h1>
        <p className="muted">Espace de gestion du syndic</p>
        <LoginForm />
        {usingDevPassword() && (
          <p className="hint">Mode développement : mot de passe « admin » (définissez ADMIN_PASSWORD).</p>
        )}
      </div>
    </main>
  );
}

"use client";
import { useState } from "react";

export default function LoginForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (r.ok) window.location.href = "/admin";
    else {
      setError((await r.json()).error ?? "Erreur");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <input
        type="password"
        placeholder="Mot de passe"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoFocus
        autoComplete="current-password"
      />
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy || !password}>
        {busy ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppData, Stored } from "@/lib/types";
import Dashboard from "./tabs/Dashboard";
import Cotisations from "./tabs/Cotisations";
import Depenses from "./tabs/Depenses";
import Caisses from "./tabs/Caisses";
import Budget from "./tabs/Budget";
import Travaux from "./tabs/Travaux";
import Apparts from "./tabs/Apparts";
import Reglages from "./tabs/Reglages";

const TABS = [
  { id: "dashboard", label: "Accueil", icon: "◉" },
  { id: "cotisations", label: "Cotisations", icon: "▦" },
  { id: "depenses", label: "Dépenses", icon: "↘" },
  { id: "caisses", label: "Caisses", icon: "▣" },
  { id: "budget", label: "Budget", icon: "◔" },
  { id: "travaux", label: "Travaux", icon: "⚒" },
  { id: "apparts", label: "Apparts", icon: "⌂" },
  { id: "reglages", label: "Réglages", icon: "⚙" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type SaveStatus = "saved" | "pending" | "saving" | "error";

export default function AdminApp({
  initial, links, storage,
}: { initial: Stored; links: Record<number, string>; storage: string }) {
  const [data, setData] = useState<AppData>(initial.data);
  const [tab, setTab] = useState<TabId>("dashboard");
  const [status, setStatus] = useState<SaveStatus>("saved");
  const dataRef = useRef(initial.data);
  const versionRef = useRef(initial.version);
  const pending = useRef<AppData | null>(null);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const h = location.hash.slice(1) as TabId;
    if (TABS.some((t) => t.id === h)) setTab(h);
  }, []);

  const go = (t: TabId) => {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
    window.scrollTo({ top: 0 });
  };

  const flush = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    while (pending.current) {
      const body = pending.current;
      pending.current = null;
      setStatus("saving");
      try {
        const r = await fetch("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version: versionRef.current, data: body }),
        });
        if (r.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (r.status === 409) {
          const j = (await r.json()) as { current: Stored };
          alert("Les données ont été modifiées depuis un autre appareil. Les dernières données vont être affichées ; refaites votre dernière modification.");
          versionRef.current = j.current.version;
          dataRef.current = j.current.data;
          setData(j.current.data);
          pending.current = null;
          break;
        }
        if (!r.ok) throw new Error(String(r.status));
        versionRef.current = ((await r.json()) as { version: number }).version;
      } catch {
        pending.current = pending.current ?? body;
        saving.current = false;
        setStatus("error");
        timer.current = setTimeout(flush, 4000);
        return;
      }
    }
    saving.current = false;
    setStatus(pending.current ? "pending" : "saved");
  }, []);

  const update = useCallback(
    (fn: (draft: AppData) => void) => {
      const next = structuredClone(dataRef.current);
      fn(next);
      dataRef.current = next;
      setData(next);
      pending.current = next;
      setStatus("pending");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 400);
    },
    [flush],
  );

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (pending.current || saving.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  const props = { data, update };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark small">31</div>
          <div>
            <strong>{data.settings.buildingName}</strong>
            <span className="muted small">Syndic</span>
          </div>
        </div>
        <span className={`save ${status}`}>
          {status === "saved" ? "✓ Enregistré" : status === "error" ? "⚠ Hors ligne – nouvel essai…" : "Enregistrement…"}
        </span>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => go(t.id)}>
            <span className="ico">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <main className="content">
        {tab === "dashboard" && <Dashboard {...props} go={go} />}
        {tab === "cotisations" && <Cotisations {...props} />}
        {tab === "depenses" && <Depenses {...props} />}
        {tab === "caisses" && <Caisses {...props} />}
        {tab === "budget" && <Budget {...props} />}
        {tab === "travaux" && <Travaux {...props} />}
        {tab === "apparts" && <Apparts {...props} links={links} />}
        {tab === "reglages" && <Reglages {...props} storage={storage} />}
      </main>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import type { AppData } from "@/lib/types";

export type Update = (fn: (draft: AppData) => void) => void;
export interface TabProps {
  data: AppData;
  update: Update;
}

export function Kpi({ label, value, tone }: { label: string; value: string; tone?: "ok" | "due" }) {
  return (
    <div className={`kpi ${tone ?? ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function Field({ label, children, grow }: { label: string; children: React.ReactNode; grow?: boolean }) {
  return (
    <label className={`field ${grow ? "grow" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Champ numérique qui n'enregistre qu'à la sortie du champ */
export function NumberInput({
  value, onCommit, min = 0, step = "any", placeholder,
}: { value: number; onCommit: (n: number) => void; min?: number; step?: string; placeholder?: string }) {
  const [v, setV] = useState(String(value || ""));
  useEffect(() => setV(String(value || "")), [value]);
  const commit = () => {
    const n = Number(v.replace(",", ".")) || 0;
    if (n !== value) onCommit(n);
  };
  return (
    <input
      inputMode="decimal"
      value={v}
      min={min}
      step={step}
      placeholder={placeholder ?? "0"}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Champ texte qui n'enregistre qu'à la sortie du champ */
export function TextInput({
  value, onCommit, placeholder, type = "text",
}: { value: string; onCommit: (s: string) => void; placeholder?: string; type?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      type={type}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v.trim())}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function CaisseSelect({ data, value, onChange }: { data: AppData; value: string; onChange: (id: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {data.caisses.map((c) => (
        <option key={c.id} value={c.id}>{c.name}</option>
      ))}
    </select>
  );
}

export function CategorySelect({ data, value, onChange }: { data: AppData; value: string; onChange: (c: string) => void }) {
  const cats = data.settings.categories.includes(value) || !value ? data.settings.categories : [...data.settings.categories, value];
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {cats.map((c) => (
        <option key={c} value={c}>{c}</option>
      ))}
    </select>
  );
}

export function YearSelect({ value, onChange, from }: { value: number; onChange: (y: number) => void; from: number }) {
  const now = new Date().getFullYear();
  const years: number[] = [];
  for (let y = Math.min(from, now); y <= now + 1; y++) years.push(y);
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} className="compact">
      {years.map((y) => (
        <option key={y} value={y}>{y}</option>
      ))}
    </select>
  );
}

export function Segmented<T extends string>({
  options, value, onChange,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Bar({ value, max, over }: { value: number; max: number; over?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={`bar ${over || (max > 0 && value > max) ? "over" : ""}`}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function fmtDate(d: string): string {
  return new Date(d + (d.length === 10 ? "T12:00:00" : "")).toLocaleDateString("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
  });
}

/** Normalise un numéro marocain pour wa.me (06… → 2126…) */
export function waNumber(phone: string): string {
  let p = phone.replace(/[^\d+]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  else if (p.startsWith("00")) p = p.slice(2);
  else if (p.startsWith("0")) p = "212" + p.slice(1);
  return p;
}

export function waLink(phone: string, text: string): string {
  const n = phone ? waNumber(phone) : "";
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

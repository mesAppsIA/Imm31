"use client";
import { useState, useTransition } from "react";
import { Archive, ArchiveRestore, Loader2, Plus, Save } from "lucide-react";
import { FormError } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { saveCategory, saveSupplier } from "@/domains/finance/actions";

type Axis = "syndic" | "fibre" | "travaux" | "divers";
const AXES: [Axis, string][] = [
  ["syndic", "Syndic"],
  ["fibre", "Fibre"],
  ["travaux", "Travaux"],
  ["divers", "Divers"],
];

function useSave() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.ok) after?.();
      else setError(r.error ?? "Erreur");
    });
  return { pending, error, run };
}

function CategoryRow({ c }: { c: { id: string; name: string; axis: Axis; archived: boolean } }) {
  const [name, setName] = useState(c.name);
  const [axis, setAxis] = useState<Axis>(c.axis);
  const { pending, error, run } = useSave();
  const dirty = name !== c.name || axis !== c.axis;
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Nom de la catégorie" value={name} onChange={(e) => setName(e.target.value)} className="h-9 min-w-36 flex-1" disabled={c.archived} />
        <Select aria-label="Axe" value={axis} onChange={(e) => setAxis(e.target.value as Axis)} className="h-9 w-28" disabled={c.archived}>
          {AXES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        {c.archived && <Badge>Archivée</Badge>}
        {dirty && (
          <Button size="icon" variant="ghost" aria-label="Enregistrer" disabled={pending} onClick={() => run(() => saveCategory({ id: c.id, name, axis, archived: c.archived }))}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          aria-label={c.archived ? "Désarchiver" : "Archiver"}
          disabled={pending}
          onClick={() => run(() => saveCategory({ id: c.id, name: c.name, axis: c.axis, archived: !c.archived }))}
        >
          {c.archived ? <ArchiveRestore /> : <Archive />}
        </Button>
      </div>
      <FormError message={error} />
    </li>
  );
}

export function CategoryEditor({ categories }: { categories: { id: string; name: string; axis: Axis; archived: boolean }[] }) {
  const [name, setName] = useState("");
  const [axis, setAxis] = useState<Axis>("syndic");
  const { pending, error, run } = useSave();
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y">
        {categories.map((c) => (
          <CategoryRow key={c.id} c={c} />
        ))}
      </ul>
      <form
        className="flex flex-wrap gap-2 border-t pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveCategory({ name, axis }), () => setName(""));
        }}
      >
        <Input aria-label="Nouvelle catégorie" placeholder="Nouvelle catégorie" value={name} onChange={(e) => setName(e.target.value)} className="min-w-36 flex-1" />
        <Select aria-label="Axe de la nouvelle catégorie" value={axis} onChange={(e) => setAxis(e.target.value as Axis)} className="w-28">
          {AXES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={pending}>
          <Plus /> Ajouter
        </Button>
      </form>
      <FormError message={error} />
    </div>
  );
}

type Sup = { id?: string; name: string; phone: string; email: string; notes: string };

function SupplierRow({ s, onSaved }: { s: Sup; onSaved?: () => void }) {
  const [v, setV] = useState(s);
  const { pending, error, run } = useSave();
  const dirty = JSON.stringify(v) !== JSON.stringify(s);
  const set = (k: keyof Sup) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1.2fr_auto]">
        <Input aria-label="Nom du fournisseur" placeholder="Nom" value={v.name} onChange={set("name")} className="h-9" />
        <Input aria-label="Téléphone du fournisseur" placeholder="Téléphone" value={v.phone} onChange={set("phone")} className="h-9" />
        <Input aria-label="E-mail du fournisseur" placeholder="E-mail" value={v.email} onChange={set("email")} className="h-9" />
        <Button
          size={s.id ? "icon" : "default"}
          variant={s.id ? "ghost" : "default"}
          aria-label={s.id ? "Enregistrer le fournisseur" : undefined}
          disabled={pending || (!dirty && !!s.id)}
          onClick={() =>
            run(
              () => saveSupplier({ ...v, id: s.id }),
              () => {
                if (!s.id) setV({ name: "", phone: "", email: "", notes: "" });
                onSaved?.();
              },
            )
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : s.id ? <Save /> : <Plus />}
          {!s.id && "Ajouter"}
        </Button>
      </div>
      <FormError message={error} />
    </li>
  );
}

export function SupplierEditor({ suppliers }: { suppliers: Sup[] }) {
  return (
    <div className="flex flex-col gap-3">
      {suppliers.length === 0 && <p className="text-sm text-muted-foreground">Aucun fournisseur.</p>}
      <ul className="divide-y">
        {suppliers.map((s) => (
          <SupplierRow key={s.id} s={s} />
        ))}
      </ul>
      <div className="border-t pt-1">
        <p className="pt-2 text-xs font-medium text-muted-foreground">Nouveau fournisseur</p>
        <ul>
          <SupplierRow s={{ name: "", phone: "", email: "", notes: "" }} />
        </ul>
      </div>
    </div>
  );
}

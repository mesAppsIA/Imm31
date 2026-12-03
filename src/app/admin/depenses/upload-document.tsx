"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { FormError } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function UploadDocument({ entityId, onDone }: { entityId: string; onDone?: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return setError("Fichier trop volumineux (4 Mo maximum).");
    setPending(true);
    setError(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("entityType", "expense");
    fd.set("entityId", entityId);
    const res = await fetch("/api/documents", { method: "POST", body: fd }).catch(() => null);
    setPending(false);
    if (!res?.ok) {
      const body = (await res?.json().catch(() => null)) as { error?: string } | null;
      return setError(body?.error ?? "Dépôt impossible.");
    }
    router.refresh();
    onDone?.();
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">PDF ou photo (JPEG, PNG, WebP, HEIC), 4 Mo maximum. Stockage privé.</p>
      <div className="flex flex-wrap gap-2">
        <Input
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
          aria-label="Justificatif"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="min-w-48 flex-1"
        />
        <Button type="button" onClick={submit} disabled={!file || pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Upload />} Déposer
        </Button>
      </div>
      <FormError message={error} />
    </div>
  );
}

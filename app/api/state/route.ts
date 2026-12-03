import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { ConflictError, load, save } from "@/lib/store";
import type { AppData } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  return NextResponse.json(await load());
}

export async function PUT(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const body = (await req.json()) as { version?: number; data?: AppData };
  if (typeof body.version !== "number" || !body.data || !Array.isArray(body.data.apartments)) {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  }
  try {
    const saved = await save(body.version, body.data);
    return NextResponse.json({ version: saved.version });
  } catch (e) {
    if (e instanceof ConflictError) {
      return NextResponse.json({ error: "conflict", current: await load() }, { status: 409 });
    }
    throw e;
  }
}

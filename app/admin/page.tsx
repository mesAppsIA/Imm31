import { redirect } from "next/navigation";
import { aptLinks, isAdmin } from "@/lib/auth";
import { APT_COUNT } from "@/lib/defaults";
import { load, storageMode } from "@/lib/store";
import AdminApp from "@/components/AdminApp";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await isAdmin())) redirect("/login");
  const stored = await load();
  return <AdminApp initial={stored} links={aptLinks(APT_COUNT)} storage={storageMode} />;
}

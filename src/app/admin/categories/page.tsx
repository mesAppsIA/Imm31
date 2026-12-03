import type { Metadata } from "next";
import { PageHeader } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { listCategories, listSuppliers } from "@/domains/finance/queries";
import { CategoryEditor, SupplierEditor } from "./categories-client";

export const metadata: Metadata = { title: "Catégories et fournisseurs" };

export default async function CategoriesPage() {
  const { supabase } = await requireAdmin();
  const [categories, suppliers] = await Promise.all([listCategories(supabase), listSuppliers(supabase)]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Catégories et fournisseurs" description="Une catégorie utilisée n'est jamais supprimée : elle s'archive." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Catégories de dépenses</CardTitle>
            <CardDescription>L&apos;axe analytique est proposé par défaut à la saisie.</CardDescription>
          </CardHeader>
          <CardContent>
            <CategoryEditor categories={categories.map((c) => ({ id: c.id, name: c.name, axis: c.default_axis, archived: !!c.archived_at }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Fournisseurs</CardTitle>
          </CardHeader>
          <CardContent>
            <SupplierEditor suppliers={suppliers.map((s) => ({ id: s.id, name: s.name, phone: s.phone ?? "", email: s.email ?? "", notes: s.notes ?? "" }))} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Mon compte" };

export default async function AccountPage() {
  const { user } = await requireAdmin();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Mon compte" description={user.email ?? undefined} />
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Changer le mot de passe</CardTitle>
          <CardDescription>12 caractères minimum, avec minuscule, majuscule et chiffre.</CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}

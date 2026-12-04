import { expect, test } from "@playwright/test";

/**
 * Parcours administrateur en LECTURE SEULE contre la vraie base : aucune écriture.
 * Identifiants fournis par variables d'environnement (jamais dans le dépôt) ; ignoré sinon.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

test.describe("Reçus : accès protégé", () => {
  test("reçu admin sans session : refusé", async ({ request }) => {
    const r = await request.get("/api/receipts/00000000-0000-4000-8000-000000000000");
    expect(r.status()).toBe(401);
  });
  test("reçu portail sans lien : introuvable", async ({ request }) => {
    const r = await request.get("/api/portal/receipts/00000000-0000-4000-8000-000000000000");
    expect(r.status()).toBe(404);
  });
  test("pages de la phase 2 protégées", async ({ page }) => {
    for (const p of ["/admin/cotisations", "/admin/paiements/nouveau", "/admin/impayes", "/admin/tarifs", "/admin/appartements/1", "/admin/reglages", "/admin/depenses", "/admin/caisse", "/admin/budgets", "/admin/recurrentes", "/admin/categories"]) {
      await page.goto(p);
      await expect(page).toHaveURL(/\/login$/);
    }
  });
});

test.describe("Administrateur (lecture seule)", () => {
  test.skip(!email || !password, "E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD non définis");
  test.describe.configure({ mode: "serial" });

  test("navigation dans les pages de la phase 2", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(email!);
    await page.getByLabel("Mot de passe").fill(password!);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText("Attendu ce mois")).toBeVisible();

    await page.goto("/admin/appartements");
    await expect(page.locator("a[href^='/admin/appartements/']")).toHaveCount(15);

    await page.goto("/admin/appartements/7");
    await expect(page.getByRole("heading", { name: "Appartement 7" })).toBeVisible();
    await expect(page.getByText("Fibre optique")).toBeVisible();
    await expect(page.getByText("Lien privé")).toBeVisible();

    await page.goto("/admin/cotisations");
    await expect(page.getByRole("heading", { name: "Cotisations" })).toBeVisible();

    await page.goto("/admin/paiements/nouveau?appt=3");
    await expect(page.getByLabel("Appartement")).toHaveValue("3");
    await page.getByLabel("Montant (DH)").fill("12,345");
    await page.getByRole("button", { name: "Valider le paiement" }).click();
    await expect(page.getByText("Montant invalide (ex. 300 ou 150,50)")).toBeVisible(); // refus côté client, rien n'est envoyé

    await page.goto("/admin/impayes");
    await expect(page.getByRole("heading", { name: "Impayés" })).toBeVisible();
    await page.goto("/admin/tarifs");
    await expect(page.getByRole("cell", { name: "200 DH" })).toBeVisible();
    await page.goto("/admin/compte");
    await expect(page.getByRole("heading", { name: "Changer le mot de passe" })).toBeVisible();
  });

  test("mobile : menu, grille des mois, réglages, aucun débordement (lecture seule)", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(email!);
    await page.getByLabel("Mot de passe").fill(password!);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    await expect(nav).toBeVisible();
    await nav.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("link", { name: "Réglages" })).toBeVisible();
    await page.getByRole("link", { name: "Réglages" }).click();
    await expect(page.getByRole("heading", { name: "Réglages" })).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(15);

    // Grille : cocher mars coche aussi les mois impayés antérieurs et calcule le total (aucun encaissement envoyé)
    await page.goto("/admin/appartements/2");
    const grid = page.getByRole("button", { name: /^(Janv\.|Mars) 2027$/ });
    await expect(grid).toHaveCount(2);
    const before = await page.getByRole("button", { pressed: true }).count();
    await page.getByRole("button", { name: "Mars 2027" }).click();
    expect(await page.getByRole("button", { pressed: true }).count()).toBeGreaterThan(before);
    await expect(page.getByText(/\d+ mois/)).toBeVisible();

    for (const p of ["/admin", "/admin/appartements", "/admin/appartements/2", "/admin/reglages", "/admin/depenses", "/admin/caisse", "/admin/paiements", "/admin/impayes", "/admin/budgets", "/admin/recurrentes", "/admin/cotisations", "/admin/categories", "/admin/compte"]) {
      await page.goto(p);
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(w, `débordement horizontal sur ${p}`).toBeLessThanOrEqual(390);
    }
    await ctx.close();
  });
});

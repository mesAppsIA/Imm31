import { expect, test } from "@playwright/test";

test.describe("Accès administrateur", () => {
  test("toute page /admin redirige vers la connexion sans session", async ({ page }) => {
    for (const path of ["/admin", "/admin/appartements"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    }
    await expect(page.getByRole("heading", { name: "IMMEUBLE 31" })).toBeVisible();
  });

  test("la racine mène à la connexion", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("validation du formulaire et message d'erreur compréhensible", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.getByText("Adresse e-mail invalide")).toBeVisible();
    await page.getByLabel("E-mail").fill("inconnu@example.com");
    await page.getByLabel("Mot de passe").fill("mauvais-mot-de-passe");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /incorrect|tentatives/ })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("une session de portail ne donne pas accès à l'administration (test 17)", async ({ page, context }) => {
    await context.addCookies([
      { name: "imm31_portal", value: "a".repeat(43), domain: "localhost", path: "/" },
    ]);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("Portail copropriétaire", () => {
  test("sans lien : message clair, aucune donnée", async ({ page }) => {
    await page.goto("/p");
    await expect(page.getByRole("heading", { name: "Lien invalide ou expiré" })).toBeVisible();
    await expect(page.getByText("Appartement")).toHaveCount(0);
  });

  test("lien falsifié : refusé, et le jeton est effacé de la barre d'adresse", async ({ page }) => {
    await page.goto("/p#" + "Z".repeat(43));
    // Refus explicite, ou blocage si la limite de tentatives est atteinte (les deux sont des refus)
    await expect(page.getByRole("heading", { name: /Lien invalide ou expiré|Trop de tentatives/ })).toBeVisible();
    await expect(page.getByText(/Appartement \d/)).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
  });

  test("le numéro d'appartement seul ne donne aucun accès", async ({ page }) => {
    for (const path of ["/p#1", "/p/1", "/appart/1"]) {
      await page.goto(path);
      await expect(page.getByText(/Appartement 1\b/)).toHaveCount(0);
    }
  });
});

test.describe("En-têtes de sécurité et indexation", () => {
  test("pages privées : no-referrer, noindex, anti-iframe, CSP", async ({ request }) => {
    for (const path of ["/login", "/p"]) {
      const res = await request.get(path);
      const h = res.headers();
      expect(h["referrer-policy"]).toBe("no-referrer");
      expect(h["x-robots-tag"]).toContain("noindex");
      expect(h["x-frame-options"]).toBe("DENY");
      expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(h["x-powered-by"]).toBeUndefined();
    }
    const robots = await request.get("/robots.txt");
    expect(await robots.text()).toContain("Disallow: /");
  });

  test("l'API du portail refuse un jeton invalide sans poser de cookie", async ({ request }) => {
    const res = await request.post("/api/portal/session", { data: { token: "x".repeat(43) } });
    expect([401, 429]).toContain(res.status());
    expect(res.headers()["set-cookie"]).toBeUndefined();
  });
});

test("affichage mobile sans défilement horizontal", async ({ page }) => {
  for (const path of ["/login", "/p"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

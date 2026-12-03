import { describe, expect, test } from "vitest";
import { loginSchema } from "@/domains/auth/schema";
import { isPortalTokenFormat } from "@/domains/portal/token";

describe("validation", () => {
  test("connexion : e-mail et mot de passe requis", () => {
    expect(loginSchema.safeParse({ email: "syndic@exemple.ma", password: "motdepasse" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "pas-un-email", password: "motdepasse" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "syndic@exemple.ma", password: "court" }).success).toBe(false);
  });
  test("format du jeton de portail : 43 caractères base64url, jamais un numéro d'appartement", () => {
    expect(isPortalTokenFormat("a".repeat(43))).toBe(true);
    expect(isPortalTokenFormat("Ab-_9".padEnd(43, "x"))).toBe(true);
    for (const bad of ["1", "15", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "=", "a".repeat(42) + "/", null, 12]) {
      expect(isPortalTokenFormat(bad)).toBe(false);
    }
  });
});

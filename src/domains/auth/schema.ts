import { z } from "zod";

export const loginSchema = z.object({
  email: z.email({ error: "Adresse e-mail invalide" }).max(254),
  password: z.string().min(8, { error: "8 caractères minimum" }).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const passwordSchema = z
  .object({
    current: z.string().min(1, "Mot de passe actuel requis"),
    next: z
      .string()
      .min(12, "12 caractères minimum")
      .max(72, "72 caractères maximum")
      .refine((v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), "Minuscule, majuscule et chiffre requis"),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Les mots de passe ne correspondent pas" })
  .refine((v) => v.next !== v.current, { path: ["next"], message: "Le nouveau mot de passe doit être différent" });
export type PasswordInput = z.input<typeof passwordSchema>;

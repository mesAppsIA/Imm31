import { z } from "zod";

export const loginSchema = z.object({
  email: z.email({ error: "Adresse e-mail invalide" }).max(254),
  password: z.string().min(8, { error: "8 caractères minimum" }).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

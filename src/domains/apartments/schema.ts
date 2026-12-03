import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

export const apartmentSchema = z.object({
  number: z.coerce.number().int().min(1).max(15),
  owner_name: optionalText(120),
  phone: optionalText(30).refine((v) => v === null || /^\+?[0-9 .-]{6,20}$/.test(v), "Téléphone invalide"),
  email: optionalText(160).refine((v) => v === null || z.email().safeParse(v).success, "E-mail invalide"),
  status: z.enum(["owner_occupied", "rented", "vacant"]),
  notes: optionalText(1000),
});
export type ApartmentInput = z.input<typeof apartmentSchema>;

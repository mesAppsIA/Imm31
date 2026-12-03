import { expect, test } from "vitest";
import { whatsappLink } from "@/lib/whatsapp";

test("numéros marocains convertis au format international", () => {
  expect(whatsappLink("06 12 34 56 78", "Bonjour")).toBe("https://wa.me/212612345678?text=Bonjour");
  expect(whatsappLink("+212 7 12 34 56 78", "a b")).toBe("https://wa.me/212712345678?text=a%20b");
  expect(whatsappLink("0033612345678", "x")).toBe("https://wa.me/33612345678?text=x");
  expect(whatsappLink(null, "x")).toBe("https://wa.me/?text=x");
});

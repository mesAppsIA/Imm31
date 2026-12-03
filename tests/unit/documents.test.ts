import { expect, test } from "vitest";
import { detectDocument, safeFileName } from "@/domains/finance/documents";

const bytes = (...v: number[]) => new Uint8Array([...v, ...new Array(16).fill(0)]);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

test("signature binaire reconnue, type déclaré ignoré", () => {
  expect(detectDocument(bytes(...ascii("%PDF-1.7")))?.mime).toBe("application/pdf");
  expect(detectDocument(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
  expect(detectDocument(bytes(0x89, 0x50, 0x4e, 0x47))?.mime).toBe("image/png");
  expect(detectDocument(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")))?.mime).toBe("image/webp");
  expect(detectDocument(bytes(0, 0, 0, 0x18, ...ascii("ftypheic")))?.mime).toBe("image/heic");
  expect(detectDocument(bytes(...ascii("<html><script>")))).toBeNull();
  expect(detectDocument(bytes(...ascii("MZ")))).toBeNull();
});

test("nom de fichier assaini", () => {
  expect(safeFileName("../../etc/passwd")).toBe("....etcpasswd");
  expect(safeFileName("Facture été 2027.pdf")).toBe("Facture ete 2027.pdf");
  expect(safeFileName("<>")).toBe("justificatif");
});

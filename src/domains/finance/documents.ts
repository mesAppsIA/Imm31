/** Contrôle des justificatifs : type déclaré ET signature binaire (le type MIME du navigateur ne suffit pas) */
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024; // limite des requêtes serverless (4,5 Mo)

const SIGNATURES: { mime: string; ext: string; test: (b: Uint8Array) => boolean }[] = [
  { mime: "application/pdf", ext: "pdf", test: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  {
    mime: "image/webp",
    ext: "webp",
    test: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
  {
    mime: "image/heic",
    ext: "heic",
    test: (b) => String.fromCharCode(...b.slice(4, 8)) === "ftyp" && /^(heic|heix|mif1|msf1|hevc)$/.test(String.fromCharCode(...b.slice(8, 12))),
  },
];

export function detectDocument(bytes: Uint8Array): { mime: string; ext: string } | null {
  const s = SIGNATURES.find((x) => x.test(bytes));
  return s ? { mime: s.mime, ext: s.ext } : null;
}

export function safeFileName(name: string): string {
  const base = name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").trim().slice(0, 100);
  return base || "justificatif";
}

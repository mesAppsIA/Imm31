/** Format d'un jeton de portail : 32 octets aléatoires encodés en base64url (43 caractères) */
export const PORTAL_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const PORTAL_COOKIE = "imm31_portal";
export const PORTAL_COOKIE_MAX_AGE = 60 * 60 * 24 * 180;

export function isPortalTokenFormat(t: unknown): t is string {
  return typeof t === "string" && PORTAL_TOKEN_RE.test(t);
}

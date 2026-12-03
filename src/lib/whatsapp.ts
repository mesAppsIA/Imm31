/** Lien WhatsApp (wa.me) ; numéros marocains 06/07/05 convertis au format international 212 */
export function whatsappLink(phone: string | null | undefined, message: string): string {
  let digits = (phone ?? "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^0[5-7]\d{8}$/.test(digits)) digits = `212${digits.slice(1)}`;
  const text = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

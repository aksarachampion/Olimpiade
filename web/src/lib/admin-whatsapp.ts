export const ADMIN_WHATSAPP_MESSAGE =
  "Halo Admin Aksara Champion, saya ingin bertanya mengenai pendaftaran dan informasi olimpiade.";

/** Accept common input forms, but return only a valid Indonesian international number. */
export function normalizeAdminWhatsAppNumber(raw: string | undefined | null): string | null {
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;

  return /^62\d{8,13}$/.test(digits) ? digits : null;
}

export function createAdminWhatsAppHref(raw: string | undefined | null, message: string = ADMIN_WHATSAPP_MESSAGE): string | null {
  const number = normalizeAdminWhatsAppNumber(raw);
  if (!number) return null;

  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function getAdminWhatsAppHref(message?: string): string | null {
  return createAdminWhatsAppHref(process.env.NEXT_PUBLIC_ADMIN_WHATSAPP_NUMBER, message);
}

// Currency and locale come from the backend (GET /api/config) via configureFormat(); nothing is hard-coded per page.
let current = { currency: 'USD', locale: 'en-US' };
let money = new Intl.NumberFormat(current.locale, { style: 'currency', currency: current.currency });
let dateTime = new Intl.DateTimeFormat(current.locale, { dateStyle: 'medium', timeStyle: 'short' });
let dateOnly = new Intl.DateTimeFormat(current.locale, { dateStyle: 'medium' });

export function configureFormat(config: { currency: string; locale: string }): void {
  if (config.currency === current.currency && config.locale === current.locale) return;
  current = { currency: config.currency, locale: config.locale };
  money = new Intl.NumberFormat(current.locale, { style: 'currency', currency: current.currency });
  dateTime = new Intl.DateTimeFormat(current.locale, { dateStyle: 'medium', timeStyle: 'short' });
  dateOnly = new Intl.DateTimeFormat(current.locale, { dateStyle: 'medium' });
}

export const formatMoney = (value: number): string => money.format(value);
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));
export const formatDate = (iso: string): string => dateOnly.format(new Date(iso));

export function statusLabel(status: string): string {
  const s = status.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function initials(name: string): string {
  const parts = name.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

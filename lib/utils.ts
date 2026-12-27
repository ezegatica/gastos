import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(
  amount: number,
  currency: string,
  options?: { signed?: boolean; decimals?: number }
): string {
  const decimals = options?.decimals ?? (Math.abs(amount) % 1 === 0 ? 0 : 2);
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(abs);

  const prefix =
    amount < -0.004 ? '-' : options?.signed && amount > 0.004 ? '+' : '';
  const symbol = currencySymbol(currency);
  return `${prefix}${symbol}${formatted}`;
}

export function currencySymbol(currency: string): string {
  switch (currency.toUpperCase()) {
    case 'ARS':
    case 'USD':
    case 'CLP':
    case 'UYU':
    case 'MXN':
      return `${currency.toUpperCase()} $`;
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'BRL':
      return 'R$';
    case 'JPY':
      return '¥';
    default:
      return `${currency.toUpperCase()} `;
  }
}

export function formatDateShort(isoDate: string): string {
  const raw = isoDate.length === 10 ? `${isoDate}T12:00:00Z` : isoDate;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC'
  });
}

export function formatDateTimeAR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Argentina/Buenos_Aires'
  });
}

export function toDateInputValue(iso: string): string {
  return iso.slice(0, 10);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const US_TIMEZONES = new Set([
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Detroit',
  'America/Boise',
  'America/Juneau',
  'America/Sitka',
  'America/Metlakatla',
  'America/Nome',
  'America/Yakutat',
  'America/Adak',
  'America/Menominee'
]);

function isUsTimezone(tz: string): boolean {
  return (
    US_TIMEZONES.has(tz) ||
    tz.startsWith('America/Indiana/') ||
    tz.startsWith('America/Kentucky/') ||
    tz.startsWith('America/North_Dakota/')
  );
}

export function resolveDateLocaleFromEnv(opts: {
  language?: string;
  languages?: readonly string[];
  timeZone?: string;
}): string {
  const primary = opts.language?.trim() || opts.languages?.[0]?.trim() || '';
  if (!primary) return 'es-AR';

  if (primary.toLowerCase() === 'en-us') {
    const hasSpanish = (opts.languages ?? []).some((l) =>
      l.toLowerCase().startsWith('es')
    );
    const nonUsTz = Boolean(opts.timeZone && !isUsTimezone(opts.timeZone));
    if (hasSpanish || nonUsTz) {
      return 'es-AR';
    }
  }

  return primary;
}

export function resolveDateLocale(): string {
  if (typeof navigator === 'undefined') return 'es-AR';
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timeZone = undefined;
  }
  return resolveDateLocaleFromEnv({
    language: navigator.language,
    languages: navigator.languages,
    timeZone
  });
}

export function isSundayFirstLocale(locale: string): boolean {
  const lower = locale.toLowerCase();
  return (
    lower === 'en-us' ||
    lower === 'en-ca' ||
    lower === 'ja' ||
    lower.startsWith('ja-') ||
    lower === 'pt-br'
  );
}

export function formatDateInputDisplay(
  ymd: string,
  locale = 'es-AR'
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return '';
  const d = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(d);
}

export function formatDateTimeInputDisplay(
  localIso: string,
  locale = 'es-AR'
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(localIso.trim());
  if (!match) return '';
  const d = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5])
  );
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(d);
}

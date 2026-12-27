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

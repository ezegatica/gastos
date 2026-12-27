export const MAX_TRIP_MEMBERS = 20;
export const MAX_EXPENSE_TITLE_LEN = 120;
export const MAX_EXPENSE_LOCATION_LEN = 120;
export const MAX_EXPENSE_NOTES_LEN = 1000;
export const MAX_CATEGORIES_PER_TRIP = 30;
export const MAX_PAYMENT_PROFILES_PER_USER = 15;
export const MAX_ACTIVE_INVITE_LINKS_PER_TRIP = 10;

export const PRIORITY_CURRENCIES = [
  { code: 'ARS', label: 'Peso argentino', flag: '🇦🇷' },
  { code: 'USD', label: 'Dólar estadounidense', flag: '🇺🇸' },
  { code: 'EUR', label: 'Euro', flag: '🇪🇺' },
  { code: 'BRL', label: 'Real brasileño', flag: '🇧🇷' },
  { code: 'CLP', label: 'Peso chileno', flag: '🇨🇱' },
  { code: 'UYU', label: 'Peso uruguayo', flag: '🇺🇾' }
] as const;

export const EXTRA_CURRENCIES = [
  { code: 'GBP', label: 'Libra esterlina', flag: '🇬🇧' },
  { code: 'JPY', label: 'Yen japonés', flag: '🇯🇵' },
  { code: 'CHF', label: 'Franco suizo', flag: '🇨🇭' },
  { code: 'CAD', label: 'Dólar canadiense', flag: '🇨🇦' },
  { code: 'MXN', label: 'Peso mexicano', flag: '🇲🇽' },
  { code: 'COP', label: 'Peso colombiano', flag: '🇨🇴' },
  { code: 'PEN', label: 'Sol peruano', flag: '🇵🇪' },
  { code: 'PYG', label: 'Guaraní paraguayo', flag: '🇵🇾' },
  { code: 'BOB', label: 'Boliviano', flag: '🇧🇴' },
  { code: 'AUD', label: 'Dólar australiano', flag: '🇦🇺' },
  { code: 'NZD', label: 'Dólar neozelandés', flag: '🇳🇿' },
  { code: 'CNY', label: 'Yuan chino', flag: '🇨🇳' },
  { code: 'KRW', label: 'Won surcoreano', flag: '🇰🇷' },
  { code: 'SEK', label: 'Corona sueca', flag: '🇸🇪' },
  { code: 'NOK', label: 'Corona noruega', flag: '🇳🇴' },
  { code: 'DKK', label: 'Corona danesa', flag: '🇩🇰' },
  { code: 'PLN', label: 'Zloty polaco', flag: '🇵🇱' },
  { code: 'CZK', label: 'Corona checa', flag: '🇨🇿' },
  { code: 'TRY', label: 'Lira turca', flag: '🇹🇷' },
  { code: 'THB', label: 'Baht tailandés', flag: '🇹🇭' }
] as const;

export const ALL_CURRENCIES = [...PRIORITY_CURRENCIES, ...EXTRA_CURRENCIES];
export const PRIORITY_CURRENCY_CODES = new Set<string>(
  PRIORITY_CURRENCIES.map(c => c.code)
);

export const ARS_RATE_SOURCES = [
  { id: 'bolsa', label: 'MEP' },
  { id: 'oficial', label: 'Oficial' },
  { id: 'blue', label: 'Blue' },
  { id: 'tarjeta', label: 'Tarjeta' },
  { id: 'cripto', label: 'Cripto' }
] as const;

export type ArsRateSource = (typeof ARS_RATE_SOURCES)[number]['id'];

export const DEFAULT_CATEGORIES = [
  { name: 'Transporte', icon: 'car', color: '#4B5842' },
  { name: 'Comida', icon: 'utensils', color: '#8FB339' },
  { name: 'Hospedaje', icon: 'bed', color: '#6E7F5B' },
  { name: 'Actividades', icon: 'ticket', color: '#B7CE63' },
  { name: 'Misceláneo', icon: 'package', color: '#7D8478' }
] as const;

export const CATEGORY_ICON_OPTIONS = [
  'car',
  'plane',
  'train',
  'bus',
  'utensils',
  'coffee',
  'wine',
  'bed',
  'home',
  'ticket',
  'camera',
  'shopping-bag',
  'heart-pulse',
  'wifi',
  'fuel',
  'package',
  'tag'
] as const;

export const CATEGORY_COLOR_OPTIONS = [
  '#4B5842',
  '#6E7F5B',
  '#8FB339',
  '#B7CE63',
  '#7D8478',
  '#B84232',
  '#C48A28',
  '#46727A'
] as const;

export function getCurrencyMeta(code: string) {
  const upper = code.toUpperCase();
  return (
    ALL_CURRENCIES.find(c => c.code === upper) ?? {
      code: upper,
      label: upper,
      flag: '💱'
    }
  );
}

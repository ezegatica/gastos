import { prisma } from './db';

const FX_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const FETCH_TIMEOUT_MS = 5000;

export interface DolarApiDollarRow {
  casa: string;
  nombre?: string;
  compra?: number;
  venta?: number;
  fechaActualizacion?: string;
}

export interface DolarApiCotizacionRow {
  moneda: string;
  casa?: string;
  nombre?: string;
  compra?: number;
  venta?: number;
  fechaActualizacion?: string;
}

export interface FxRatesResult {
  baseCurrency: string;
  arsRateSource: string;
  rates: Record<string, number>;
  sources: Record<string, 'API' | 'FIXED' | 'IDENTITY'>;
  updatedAt: string;
}

function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Fetches ARS rates from DolarAPI.
 * Returns a map where rates[CODE] = "1 CODE = X ARS".
 * When arsSource !== 'oficial', EUR/BRL/CLP/UYU are triangulated through the
 * selected USD casa so all foreign currencies remain consistent with MEP/Tarjeta/Blue.
 */
export async function fetchDolarApiRates(
  arsSource = 'bolsa'
): Promise<Record<string, number>> {
  const sourceKey = arsSource.toLowerCase();
  const [dolaresRes, cotizacionesRes] = await Promise.all([
    fetch('https://dolarapi.com/v1/dolares', {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: 'no-store'
    }),
    fetch('https://dolarapi.com/v1/cotizaciones', {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: 'no-store'
    })
  ]);

  if (!dolaresRes.ok) {
    throw new Error(`DolarAPI dolares respondió ${dolaresRes.status}`);
  }

  const dolares = (await dolaresRes.json()) as DolarApiDollarRow[];
  const findDollar = (casa: string) =>
    dolares.find(
      (d) =>
        d.casa?.toLowerCase() === casa &&
        typeof d.venta === 'number' &&
        Number.isFinite(d.venta) &&
        d.venta > 0
    );

  const selectedUsd =
    findDollar(sourceKey) ?? findDollar('bolsa') ?? findDollar('oficial');
  const oficialUsd = findDollar('oficial');

  if (!selectedUsd?.venta) {
    throw new Error('No se pudo obtener la cotización USD de DolarAPI');
  }

  const rates: Record<string, number> = {
    ARS: 1,
    USD: selectedUsd.venta
  };

  if (cotizacionesRes.ok) {
    const cotizaciones = (await cotizacionesRes.json()) as DolarApiCotizacionRow[];
    const oficialUsdVenta = oficialUsd?.venta ?? selectedUsd.venta;
    const multiplier =
      sourceKey !== 'oficial' && oficialUsdVenta > 0
        ? selectedUsd.venta / oficialUsdVenta
        : 1;

    for (const row of cotizaciones) {
      const code = row.moneda?.toUpperCase();
      if (!code || code === 'USD' || code === 'ARS') continue;
      if (typeof row.venta !== 'number' || !Number.isFinite(row.venta) || row.venta <= 0) {
        continue;
      }
      if (!['EUR', 'BRL', 'CLP', 'UYU'].includes(code)) continue;
      rates[code] = Number((row.venta * multiplier).toFixed(6));
    }
  }

  return rates;
}

/**
 * Fetches international FX rates using fawazahmed0 currency-api (primary)
 * with frankfurter.dev as fallback.
 * Returns a map where rates[CODE] = "1 CODE = X baseCurrency".
 */
export async function fetchInternationalRates(
  baseCurrency: string
): Promise<Record<string, number>> {
  const baseUpper = baseCurrency.toUpperCase().trim();
  if (!/^[A-Z]{3,6}$/.test(baseUpper)) {
    throw new Error('Moneda base inválida');
  }
  const baseLower = baseUpper.toLowerCase();

  try {
    const res = await fetch(
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${encodeURIComponent(baseLower)}.json`,
      {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: 'no-store'
      }
    );
    if (!res.ok) {
      throw new Error(`currency-api respondió ${res.status}`);
    }
    const json = (await res.json()) as Record<string, unknown>;
    const table = json[baseLower] as Record<string, number> | undefined;
    if (!table || typeof table !== 'object') {
      throw new Error('Formato inesperado de currency-api');
    }

    const rates: Record<string, number> = { [baseUpper]: 1 };
    for (const [rawCode, perBase] of Object.entries(table)) {
      const code = rawCode.toUpperCase();
      if (code === baseUpper) continue;
      if (typeof perBase === 'number' && Number.isFinite(perBase) && perBase > 0) {
        // currency-api gives: 1 BASE = perBase CODE -> invert to get 1 CODE = X BASE
        rates[code] = Number((1 / perBase).toFixed(8));
      }
    }
    return rates;
  } catch {
    // Fallback to Frankfurter
    const res = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(baseUpper)}`,
      {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: 'no-store'
      }
    );
    if (!res.ok) {
      throw new Error(`Frankfurter respondió ${res.status}`);
    }
    const json = (await res.json()) as { rates?: Record<string, number> };
    const table = json.rates ?? {};
    const rates: Record<string, number> = { [baseUpper]: 1 };
    for (const [rawCode, perBase] of Object.entries(table)) {
      const code = rawCode.toUpperCase();
      if (code === baseUpper) continue;
      if (typeof perBase === 'number' && Number.isFinite(perBase) && perBase > 0) {
        rates[code] = Number((1 / perBase).toFixed(8));
      }
    }
    return rates;
  }
}

async function readCachedRates(
  dateKey: string,
  provider: string,
  baseCurrency: string
): Promise<{ rates: Record<string, number>; fetchedAt: Date } | null> {
  try {
    const cached = await prisma.fxRateCache.findUnique({
      where: {
        dateKey_provider_baseCurrency: {
          dateKey,
          provider,
          baseCurrency
        }
      }
    });
    if (!cached) return null;
    const rates = cached.ratesJson as Record<string, number>;
    if (!rates || typeof rates !== 'object') return null;
    return { rates, fetchedAt: cached.fetchedAt };
  } catch {
    return null;
  }
}

async function writeCachedRates(
  dateKey: string,
  provider: string,
  baseCurrency: string,
  rates: Record<string, number>
): Promise<void> {
  try {
    await prisma.fxRateCache.upsert({
      where: {
        dateKey_provider_baseCurrency: {
          dateKey,
          provider,
          baseCurrency
        }
      },
      update: {
        ratesJson: rates,
        fetchedAt: new Date()
      },
      create: {
        dateKey,
        provider,
        baseCurrency,
        ratesJson: rates,
        fetchedAt: new Date()
      }
    });
  } catch {
    // Cache write failures must never break FX lookups
  }
}

/**
 * Returns rates where rates[CODE] means "1 CODE = X baseCurrency".
 * Uses FxRateCache (same UTC day, TTL 4h), fetches live if stale,
 * and applies trip-level fixedFxRates overrides on top.
 */
export async function getRatesToBase(
  baseCurrency: string,
  arsRateSource = 'bolsa',
  fixedFxRates?: Record<string, number>
): Promise<FxRatesResult> {
  const baseUpper = baseCurrency.toUpperCase();
  const sourceKey = arsRateSource.toLowerCase();
  const dateKey = getUtcDateKey();
  const provider =
    baseUpper === 'ARS' ? `dolarapi:${sourceKey}` : `intl:${sourceKey}`;

  let baseRates: Record<string, number> = { [baseUpper]: 1 };
  let updatedAt = new Date().toISOString();

  const cached = await readCachedRates(dateKey, provider, baseUpper);
  const isFresh =
    cached !== null && Date.now() - cached.fetchedAt.getTime() < FX_TTL_MS;

  if (isFresh && cached) {
    baseRates = { ...cached.rates, [baseUpper]: 1 };
    updatedAt = cached.fetchedAt.toISOString();
  } else {
    try {
      if (baseUpper === 'ARS') {
        const [dolarResult, intlResult] = await Promise.allSettled([
          fetchDolarApiRates(sourceKey),
          fetchInternationalRates('USD')
        ]);

        const dolarRates =
          dolarResult.status === 'fulfilled' ? dolarResult.value : null;
        const intlUsd =
          intlResult.status === 'fulfilled' ? intlResult.value : null;

        if (intlUsd && dolarRates?.USD) {
          // Convert international rates (1 CODE = X USD) into ARS using selected USD rate
          for (const [code, usdPerUnit] of Object.entries(intlUsd)) {
            if (code === 'ARS' || code === 'USD') continue;
            baseRates[code] = Number((usdPerUnit * dolarRates.USD).toFixed(6));
          }
        }
        if (dolarRates) {
          baseRates = { ...baseRates, ...dolarRates, ARS: 1 };
        }
        if (!dolarRates && cached) {
          baseRates = { ...cached.rates, ARS: 1 };
        }
      } else {
        const intlRates = await fetchInternationalRates(baseUpper);
        baseRates = { ...intlRates, [baseUpper]: 1 };

        if (sourceKey !== 'oficial') {
          try {
            const dolarRates = await fetchDolarApiRates(sourceKey);
            const usdToArs = dolarRates.USD;
            const usdInBase = baseRates.USD;
            if (usdToArs > 0 && usdInBase > 0) {
              // 1 ARS = (1 / usdToArs) USD = (usdInBase / usdToArs) BASE
              baseRates.ARS = Number((usdInBase / usdToArs).toFixed(8));
            }
          } catch {
            // Keep international ARS rate if DolarAPI is temporarily unreachable
          }
        }
      }

      updatedAt = new Date().toISOString();
      if (Object.keys(baseRates).length > 1) {
        await writeCachedRates(dateKey, provider, baseUpper, baseRates);
      }
    } catch {
      if (cached) {
        baseRates = { ...cached.rates, [baseUpper]: 1 };
        updatedAt = cached.fetchedAt.toISOString();
      }
    }
  }

  const rates: Record<string, number> = { ...baseRates, [baseUpper]: 1 };
  const sources: Record<string, 'API' | 'FIXED' | 'IDENTITY'> = {};

  for (const code of Object.keys(rates)) {
    sources[code] = code === baseUpper ? 'IDENTITY' : 'API';
  }

  if (fixedFxRates) {
    for (const [rawCode, val] of Object.entries(fixedFxRates)) {
      const code = rawCode.toUpperCase();
      if (code === baseUpper) continue;
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        rates[code] = val;
        sources[code] = 'FIXED';
      }
    }
  }

  return {
    baseCurrency: baseUpper,
    arsRateSource: sourceKey,
    rates,
    sources,
    updatedAt
  };
}

/**
 * Converts an amount from `fromCurrency` to `toCurrency` using `fxRateToBase`
 * (where 1 fromCurrency = fxRateToBase baseCurrency) and optional `targetRateToBase`
 * (where 1 toCurrency = targetRateToBase baseCurrency).
 */
export function convertAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  fxRateToBase: number,
  baseCurrency: string,
  targetRateToBase = 1
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  const base = baseCurrency.toUpperCase();

  if (from === to) return amount;
  const amountInBase = from === base ? amount : amount * fxRateToBase;
  if (to === base) return Math.round(amountInBase * 100) / 100;
  if (targetRateToBase <= 0) return Math.round(amountInBase * 100) / 100;
  return Math.round((amountInBase / targetRateToBase) * 100) / 100;
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  prisma: {
    fxRateCache: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue(null)
    }
  }
}));

import {
  convertAmount,
  fetchDolarApiRates,
  getRatesToBase
} from '../lib/fx';

describe('fx', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('triangulates EUR/BRL through selected USD casa when arsSource is not oficial', async () => {
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('dolarapi.com/v1/dolares')) {
        return new Response(
          JSON.stringify([
            { casa: 'oficial', venta: 1000 },
            { casa: 'bolsa', venta: 1200 }
          ]),
          { status: 200 }
        );
      }
      if (u.includes('dolarapi.com/v1/cotizaciones')) {
        return new Response(
          JSON.stringify([
            { moneda: 'USD', venta: 1000 },
            { moneda: 'EUR', venta: 1100 }, // 1.1x official USD -> 1320 at MEP
            { moneda: 'BRL', venta: 200 } // 0.2x official USD -> 240 at MEP
          ]),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const rates = await fetchDolarApiRates('bolsa');
    expect(rates.ARS).toBe(1);
    expect(rates.USD).toBe(1200);
    expect(rates.EUR).toBe(1320);
    expect(rates.BRL).toBe(240);
  });

  it('applies fixedFxRates overrides on top of fetched API rates', async () => {
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('dolarapi.com/v1/dolares')) {
        return new Response(
          JSON.stringify([
            { casa: 'oficial', venta: 1000 },
            { casa: 'bolsa', venta: 1200 }
          ]),
          { status: 200 }
        );
      }
      if (u.includes('dolarapi.com/v1/cotizaciones')) {
        return new Response(
          JSON.stringify([{ moneda: 'EUR', venta: 1100 }]),
          { status: 200 }
        );
      }
      if (u.includes('currency-api')) {
        return new Response(
          JSON.stringify({ usd: { gbp: 0.8 } }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const result = await getRatesToBase('ARS', 'bolsa', { USD: 1250 });
    expect(result.rates.ARS).toBe(1);
    expect(result.sources.ARS).toBe('IDENTITY');
    expect(result.rates.USD).toBe(1250);
    expect(result.sources.USD).toBe('FIXED');
    expect(result.rates.EUR).toBe(1320);
    expect(result.sources.EUR).toBe('API');
    // 1 GBP = (1 / 0.8) USD = 1.25 * 1200 ARS = 1500 ARS
    expect(result.rates.GBP).toBe(1500);
  });

  it('converts amounts between currencies accurately', () => {
    expect(convertAmount(100, 'USD', 'ARS', 1200, 'ARS')).toBe(120000);
    expect(convertAmount(100, 'ARS', 'ARS', 1, 'ARS')).toBe(100);
    expect(convertAmount(100, 'USD', 'EUR', 1200, 'ARS', 1320)).toBe(90.91);
  });
});

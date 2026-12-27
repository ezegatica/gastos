import { NextResponse } from 'next/server';
import { getRatesToBase } from '@/lib/fx';
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const VALID_SOURCES = new Set(['bolsa', 'oficial', 'blue', 'tarjeta', 'cripto']);

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(
    `fx:${ip}`,
    RATE_LIMITS.fx.max,
    RATE_LIMITS.fx.windowMs
  );
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Demasiadas consultas de cotización. Intentá en unos segundos.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) }
      }
    );
  }

  const url = new URL(request.url);
  const baseRaw = (url.searchParams.get('base') ?? 'ARS').toUpperCase().trim();
  const sourceRaw = (url.searchParams.get('source') ?? 'bolsa').toLowerCase().trim();

  if (!/^[A-Z]{3,6}$/.test(baseRaw)) {
    return NextResponse.json({ error: 'Moneda base inválida' }, { status: 400 });
  }

  const source = VALID_SOURCES.has(sourceRaw) ? sourceRaw : 'bolsa';

  try {
    const result = await getRatesToBase(baseRaw, source);
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600'
      }
    });
  } catch (err) {
    console.error('[api/fx] error:', err);
    return NextResponse.json(
      { error: 'No se pudieron obtener las cotizaciones' },
      { status: 502 }
    );
  }
}

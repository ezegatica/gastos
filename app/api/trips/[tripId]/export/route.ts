import { NextResponse } from 'next/server';
import {
  generateTripCsv,
  generateTripPdf,
  generateTripPlainText,
  generateTripXlsx
} from '@/lib/export';
import { PermissionError, requireActiveMember } from '@/lib/permissions';
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
import { getTripDetailForUser } from '@/lib/trip-queries';

export const dynamic = 'force-dynamic';

function safeFilename(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'viaje';
}

export async function GET(
  request: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  const { tripId } = await context.params;
  const ip = getClientIp(request);

  try {
    const { user } = await requireActiveMember(tripId);

    const limit = checkRateLimit(
      `export:${user.id}:${ip}`,
      RATE_LIMITS.export.max,
      RATE_LIMITS.export.windowMs
    );
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas exportaciones. Intentá en unos segundos.' },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSec) }
        }
      );
    }

    const detail = await getTripDetailForUser(tripId, user.id);
    if (!detail) {
      return NextResponse.json({ error: 'Viaje no encontrado' }, { status: 404 });
    }

    const url = new URL(request.url);
    const format = (url.searchParams.get('format') ?? 'csv').toLowerCase();
    const baseName = `gastos-${safeFilename(detail.name)}`;

    if (format === 'csv') {
      const csv = generateTripCsv(detail);
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${baseName}.csv"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        }
      });
    }

    if (format === 'xlsx') {
      const buffer = await generateTripXlsx(detail);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        }
      });
    }

    if (format === 'txt') {
      const text = generateTripPlainText(detail);
      return new NextResponse(text, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="${baseName}.txt"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        }
      });
    }

    if (format === 'pdf') {
      const buffer = generateTripPdf(detail);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${baseName}.pdf"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        }
      });
    }

    return NextResponse.json(
      { error: 'Formato inválido. Usá csv, xlsx, txt o pdf.' },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof PermissionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error('[api/trips/export] error:', err);
    return NextResponse.json({ error: 'Error generando exportación' }, { status: 500 });
  }
}

import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import {
  createExpenseIdempotent,
  expensePayloadSchema
} from '@/lib/expense-service';
import { PermissionError, requireActiveMember } from '@/lib/permissions';
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
import { getTripDetailForUser } from '@/lib/trip-queries';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  const { tripId } = await context.params;
  try {
    const { user } = await requireActiveMember(tripId);
    const detail = await getTripDetailForUser(tripId, user.id);
    if (!detail) {
      return NextResponse.json({ error: 'Viaje no encontrado' }, { status: 404 });
    }
    return NextResponse.json({ expenses: detail.expenses });
  } catch (err) {
    if (err instanceof PermissionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error('[api/trips/expenses GET] error:', err);
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  const { tripId } = await context.params;
  const ip = getClientIp(request);

  try {
    const { user, trip } = await requireActiveMember(tripId);

    const limit = checkRateLimit(
      `mutation:${user.id}:${ip}`,
      RATE_LIMITS.mutation.max,
      RATE_LIMITS.mutation.windowMs
    );
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas operaciones seguidas. Esperá un momento.' },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSec) }
        }
      );
    }

    const contentLength = Number(request.headers.get('content-length') ?? 0);
    if (Number.isFinite(contentLength) && contentLength > 262_144) {
      return NextResponse.json(
        { error: 'El payload excede el tamaño máximo permitido' },
        { status: 413 }
      );
    }

    const rawBody = await request.text().catch(() => '');
    if (rawBody.length > 262_144) {
      return NextResponse.json(
        { error: 'El payload excede el tamaño máximo permitido' },
        { status: 413 }
      );
    }

    let body: unknown = null;
    try {
      body = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      body = null;
    }
    const parsed = expensePayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Datos de gasto inválidos', issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await createExpenseIdempotent({
      trip,
      actorUser: user,
      input: parsed.data
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode ?? 400 }
      );
    }

    revalidatePath(`/app/viajes/${tripId}`);
    revalidatePath('/app');

    return NextResponse.json(
      { ok: true, expenseId: result.expenseId, deduped: result.deduped },
      { status: result.deduped ? 200 : 201 }
    );
  } catch (err) {
    if (err instanceof PermissionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error('[api/trips/expenses POST] error:', err);
    return NextResponse.json({ error: 'Error interno al crear gasto' }, { status: 500 });
  }
}

import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog } from './audit';
import {
  MAX_EXPENSE_LOCATION_LEN,
  MAX_EXPENSE_NOTES_LEN,
  MAX_EXPENSE_TITLE_LEN
} from './constants';
import { prisma } from './db';
import { getRatesToBase } from './fx';
import { PermissionError, requireTripOpen } from './permissions';
import {
  allocateByWeights,
  computeExpensePayers,
  computeExpenseSplits,
  fromCents,
  toCents
} from './settlement-math';
import type { FxSource, SplitType } from './types';

export const expensePayerSchema = z.object({
  memberId: z.string().min(1),
  amount: z.number().finite().positive()
});

export const expenseSplitSchema = z.object({
  memberId: z.string().min(1),
  amount: z.number().finite().min(0).optional(),
  percentage: z.number().finite().min(0).max(100).optional(),
  shares: z.number().finite().positive().optional()
});

export const expensePayloadSchema = z.object({
  clientId: z.string().trim().min(1).max(64).optional().nullable(),
  title: z.string().trim().max(MAX_EXPENSE_TITLE_LEN).optional().nullable(),
  categoryId: z.string().min(1).optional().nullable(),
  location: z.string().trim().max(MAX_EXPENSE_LOCATION_LEN).optional().nullable(),
  notes: z.string().trim().max(MAX_EXPENSE_NOTES_LEN).optional().nullable(),
  amount: z.number().finite().positive(),
  currency: z.string().trim().min(3).max(8).transform((s) => s.toUpperCase()),
  fxRateToBase: z.number().finite().positive().optional().nullable(),
  fxSource: z.enum(['API', 'MANUAL', 'FIXED', 'IDENTITY']).optional(),
  splitType: z.enum(['EQUAL', 'EXACT', 'PERCENT', 'SHARES', 'FULL_FOR_OTHER']),
  occurredAt: z.string().min(1).optional(),
  payers: z.array(expensePayerSchema).min(1),
  splits: z.array(expenseSplitSchema).min(1)
});

export type ExpensePayloadInput = z.infer<typeof expensePayloadSchema>;

export function normalizeFixedFx(json: unknown): Record<string, number> {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    const num = Number(v);
    if (Number.isFinite(num) && num > 0) {
      result[k.toUpperCase()] = num;
    }
  }
  return result;
}

export async function resolveFxForExpense(params: {
  currency: string;
  baseCurrency: string;
  arsRateSource: string;
  fixedFxRates: Record<string, number>;
  requestedRate?: number | null;
  requestedSource?: FxSource;
}): Promise<{ rate: number; source: FxSource }> {
  const cur = params.currency.toUpperCase();
  const base = params.baseCurrency.toUpperCase();

  if (cur === base) {
    return { rate: 1, source: 'IDENTITY' };
  }

  if (
    params.requestedSource === 'MANUAL' &&
    typeof params.requestedRate === 'number' &&
    Number.isFinite(params.requestedRate) &&
    params.requestedRate > 0
  ) {
    return { rate: params.requestedRate, source: 'MANUAL' };
  }

  const fixed = params.fixedFxRates[cur];
  if (typeof fixed === 'number' && Number.isFinite(fixed) && fixed > 0) {
    return { rate: fixed, source: 'FIXED' };
  }

  try {
    const fx = await getRatesToBase(base, params.arsRateSource, params.fixedFxRates);
    const liveRate = fx.rates[cur];
    if (typeof liveRate === 'number' && Number.isFinite(liveRate) && liveRate > 0) {
      return {
        rate: liveRate,
        source: fx.sources[cur] === 'FIXED' ? 'FIXED' : 'API'
      };
    }
  } catch {
    // Fallback below
  }

  if (
    typeof params.requestedRate === 'number' &&
    Number.isFinite(params.requestedRate) &&
    params.requestedRate > 0
  ) {
    return {
      rate: params.requestedRate,
      source: params.requestedSource ?? 'MANUAL'
    };
  }

  throw new Error(
    `No se pudo obtener la cotización de ${cur} a ${base}. Ingresala manualmente.`
  );
}

export async function validateAndPrepareExpenseMath(params: {
  tripId: string;
  trip: {
    baseCurrency: string;
    arsRateSource: string;
    fixedFxRates: unknown;
  };
  input: ExpensePayloadInput;
}) {
  const { tripId, trip, input } = params;
  const totalCents = toCents(input.amount);
  if (totalCents <= 0) {
    return { ok: false as const, error: 'El monto del gasto debe ser mayor a 0' };
  }

  const payersRes = computeExpensePayers(totalCents, input.payers);
  if (!payersRes.ok) return { ok: false as const, error: payersRes.error };

  const splitsRes = computeExpenseSplits({
    totalCents,
    splitType: input.splitType as SplitType,
    entries: input.splits
  });
  if (!splitsRes.ok) return { ok: false as const, error: splitsRes.error };

  const memberIds = Array.from(
    new Set([
      ...payersRes.payers.map((p) => p.memberId),
      ...splitsRes.splits.map((s) => s.memberId)
    ])
  );

  const validMembers = await prisma.tripMember.findMany({
    where: {
      tripId,
      id: { in: memberIds }
    },
    select: { id: true }
  });

  if (validMembers.length !== memberIds.length) {
    return {
      ok: false as const,
      error: 'Uno o más participantes no pertenecen a este viaje'
    };
  }

  if (input.categoryId) {
    const category = await prisma.tripCategory.findFirst({
      where: { id: input.categoryId, tripId },
      select: { id: true }
    });
    if (!category) {
      return { ok: false as const, error: 'Categoría inválida para este viaje' };
    }
  }

  const fixedFxRates = normalizeFixedFx(trip.fixedFxRates);
  let fxRate: number;
  let fxSource: FxSource;
  try {
    const resolved = await resolveFxForExpense({
      currency: input.currency,
      baseCurrency: trip.baseCurrency,
      arsRateSource: trip.arsRateSource,
      fixedFxRates,
      requestedRate: input.fxRateToBase,
      requestedSource: input.fxSource
    });
    fxRate = resolved.rate;
    fxSource = resolved.source;
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Error resolviendo cotización'
    };
  }

  const baseTotalCents = toCents(fromCents(totalCents) * fxRate);
  if (baseTotalCents <= 0) {
    return {
      ok: false as const,
      error: 'El monto convertido a moneda base debe ser mayor a 0'
    };
  }

  const payerBaseMap = allocateByWeights(
    baseTotalCents,
    payersRes.payers.map((p) => ({ id: p.memberId, weight: p.amountCents }))
  );
  const splitBaseMap = allocateByWeights(
    baseTotalCents,
    splitsRes.splits.map((s) => ({ id: s.memberId, weight: s.amountCents }))
  );

  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    return { ok: false as const, error: 'Fecha de gasto inválida' };
  }

  return {
    ok: true as const,
    totalCents,
    baseTotalCents,
    fxRate,
    fxSource,
    occurredAt,
    payers: payersRes.payers.map((p) => ({
      memberId: p.memberId,
      amount: fromCents(p.amountCents),
      baseAmount: fromCents(payerBaseMap.get(p.memberId) ?? 0)
    })),
    splits: splitsRes.splits.map((s) => ({
      memberId: s.memberId,
      amount: fromCents(s.amountCents),
      baseAmount: fromCents(splitBaseMap.get(s.memberId) ?? 0),
      percentage: s.percentage,
      shares: s.shares
    }))
  };
}

export async function createExpenseIdempotent(params: {
  trip: {
    id: string;
    status: string;
    baseCurrency: string;
    arsRateSource: string;
    fixedFxRates: unknown;
  };
  actorUser: { id: string; displayName: string | null; email: string };
  input: ExpensePayloadInput;
}): Promise<
  | { ok: true; expenseId: string; deduped: boolean }
  | { ok: false; error: string; statusCode?: number }
> {
  const { trip, actorUser, input } = params;

  try {
    requireTripOpen(trip);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'El viaje está cerrado',
      statusCode: err instanceof PermissionError ? err.statusCode : 403
    };
  }

  if (input.clientId) {
    const existing = await prisma.expense.findUnique({
      where: {
        tripId_clientId: {
          tripId: trip.id,
          clientId: input.clientId
        }
      },
      select: { id: true }
    });
    if (existing) {
      return { ok: true, expenseId: existing.id, deduped: true };
    }
  }

  const prepared = await validateAndPrepareExpenseMath({
    tripId: trip.id,
    trip,
    input
  });
  if (!prepared.ok) {
    return { ok: false, error: prepared.error, statusCode: 400 };
  }

  const actorName = actorUser.displayName ?? actorUser.email.split('@')[0];
  const label = input.title?.trim() || `${input.currency} ${fromCents(prepared.totalCents).toFixed(2)}`;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          tripId: trip.id,
          clientId: input.clientId ?? null,
          title: input.title?.trim() || null,
          categoryId: input.categoryId ?? null,
          location: input.location?.trim() || null,
          notes: input.notes?.trim() || null,
          amount: fromCents(prepared.totalCents),
          currency: input.currency,
          fxRateToBase: prepared.fxRate,
          baseAmount: fromCents(prepared.baseTotalCents),
          fxSource: prepared.fxSource,
          splitType: input.splitType,
          occurredAt: prepared.occurredAt,
          createdById: actorUser.id,
          payers: {
            create: prepared.payers.map((p) => ({
              memberId: p.memberId,
              amount: p.amount,
              baseAmount: p.baseAmount
            }))
          },
          splits: {
            create: prepared.splits.map((s) => ({
              memberId: s.memberId,
              amount: s.amount,
              baseAmount: s.baseAmount,
              percentage: s.percentage,
              shares: s.shares
            }))
          }
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId: trip.id,
        actorUserId: actorUser.id,
        actorName,
        action: 'EXPENSE_CREATED',
        entityType: 'Expense',
        entityId: expense.id,
        summary: `Agregó "${label}" (${input.currency} ${fromCents(prepared.totalCents).toFixed(2)})`,
        diffJson: {
          amount: fromCents(prepared.totalCents),
          currency: input.currency,
          baseAmount: fromCents(prepared.baseTotalCents),
          fxRateToBase: prepared.fxRate,
          fxSource: prepared.fxSource,
          splitType: input.splitType
        }
      });

      return expense;
    });

    return { ok: true, expenseId: created.id, deduped: false };
  } catch (err) {
    if (
      input.clientId &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      const existing = await prisma.expense.findUnique({
        where: {
          tripId_clientId: {
            tripId: trip.id,
            clientId: input.clientId
          }
        },
        select: { id: true }
      });
      if (existing) {
        return { ok: true, expenseId: existing.id, deduped: true };
      }
    }
    throw err;
  }
}

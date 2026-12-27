'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import {
  MAX_ACTIVE_INVITE_LINKS_PER_TRIP,
  MAX_CATEGORIES_PER_TRIP,
  MAX_TRIP_MEMBERS
} from '@/lib/constants';
import { prisma } from '@/lib/db';
import {
  createExpenseIdempotent,
  expensePayloadSchema,
  normalizeFixedFx,
  validateAndPrepareExpenseMath
} from '@/lib/expense-service';
import { getRatesToBase } from '@/lib/fx';
import {
  sendSettlementSummaryEmail,
  sendTripInviteEmail
} from '@/lib/mailer';
import {
  PermissionError,
  requireActiveMember,
  requireTripAdmin,
  requireTripOpen,
  resolveEffectivePaymentDetails
} from '@/lib/permissions';
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import {
  allocateByWeights,
  computeBilateralEdges,
  computeMemberNets,
  fromCents,
  simplifyDebts,
  toCents
} from '@/lib/settlement-math';
import {
  generateOpaqueToken,
  hashInviteToken
} from '@/lib/trip-queries';
import type { ActionResult, FxSource } from '@/lib/types';
import { formatDateShort, formatMoney } from '@/lib/utils';

const APP_BASE_URL = (
  process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
).replace(/\/$/, '');

const INVITE_TTL_DAYS = 14;

function actorDisplayName(user: { displayName: string | null; email: string }): string {
  return user.displayName ?? user.email.split('@')[0];
}

function handleActionError(err: unknown, fallback: string): ActionResult<never> {
  if (err instanceof PermissionError) {
    return { ok: false, error: err.message };
  }
  console.error('[trip action] error:', err);
  return { ok: false, error: fallback };
}

function revalidateTrip(tripId: string) {
  revalidatePath(`/app/viajes/${tripId}`);
  revalidatePath('/app');
}

function toNum(val: { toNumber: () => number } | number): number {
  return typeof val === 'number' ? val : val.toNumber();
}

async function maybeCompleteSettlement(
  tx: Prisma.TransactionClient,
  settlementId: string | null
) {
  if (!settlementId) return;
  const remaining = await tx.settlementTransfer.count({
    where: {
      settlementId,
      status: { not: 'CONFIRMED' }
    }
  });
  if (remaining === 0) {
    await tx.settlement.update({
      where: { id: settlementId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date()
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export async function createExpenseAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult<{ expenseId: string; deduped: boolean }>> {
  try {
    const { user, trip } = await requireActiveMember(tripId);
    const limit = checkRateLimit(
      `mutation:${user.id}`,
      RATE_LIMITS.mutation.max,
      RATE_LIMITS.mutation.windowMs
    );
    if (!limit.allowed) {
      return {
        ok: false,
        error: 'Demasiadas operaciones seguidas. Esperá un momento.'
      };
    }
    const parsed = expensePayloadSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de gasto inválidos'
      };
    }

    const res = await createExpenseIdempotent({
      trip,
      actorUser: user,
      input: parsed.data
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    revalidateTrip(tripId);
    return { ok: true, data: { expenseId: res.expenseId, deduped: res.deduped } };
  } catch (err) {
    return handleActionError(err, 'No se pudo crear el gasto');
  }
}

export async function updateExpenseAction(
  tripId: string,
  expenseId: string,
  rawInput: unknown
): Promise<ActionResult<{ expenseId: string }>> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, tripId, deletedAt: null },
      select: { id: true, createdById: true, settlementId: true, title: true }
    });
    if (!existing) {
      return { ok: false, error: 'Gasto no encontrado' };
    }
    if (existing.settlementId) {
      return {
        ok: false,
        error: 'Este gasto ya forma parte de un tramo consolidado y no puede editarse'
      };
    }
    if (existing.createdById !== user.id && member.role !== 'ADMIN') {
      return {
        ok: false,
        error: 'Solo quien cargó el gasto o el administrador puede editarlo'
      };
    }

    const parsed = expensePayloadSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de gasto inválidos'
      };
    }

    const prepared = await validateAndPrepareExpenseMath({
      tripId,
      trip,
      input: parsed.data
    });
    if (!prepared.ok) {
      return { ok: false, error: prepared.error };
    }

    const label =
      parsed.data.title?.trim() ||
      existing.title ||
      `${parsed.data.currency} ${fromCents(prepared.totalCents).toFixed(2)}`;

    await prisma.$transaction(async (tx) => {
      await tx.expensePayer.deleteMany({ where: { expenseId } });
      await tx.expenseSplit.deleteMany({ where: { expenseId } });

      await tx.expense.update({
        where: { id: expenseId },
        data: {
          title: parsed.data.title?.trim() || null,
          categoryId: parsed.data.categoryId ?? null,
          location: parsed.data.location?.trim() || null,
          notes: parsed.data.notes?.trim() || null,
          amount: fromCents(prepared.totalCents),
          currency: parsed.data.currency,
          fxRateToBase: prepared.fxRate,
          baseAmount: fromCents(prepared.baseTotalCents),
          fxSource: prepared.fxSource,
          splitType: parsed.data.splitType,
          occurredAt: prepared.occurredAt,
          updatedById: user.id,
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
        }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'EXPENSE_UPDATED',
        entityType: 'Expense',
        entityId: expenseId,
        summary: `Editó "${label}" (${parsed.data.currency} ${fromCents(prepared.totalCents).toFixed(2)})`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: { expenseId } };
  } catch (err) {
    return handleActionError(err, 'No se pudo actualizar el gasto');
  }
}

export async function deleteExpenseAction(
  tripId: string,
  expenseId: string
): Promise<ActionResult> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, tripId, deletedAt: null },
      select: {
        id: true,
        createdById: true,
        settlementId: true,
        title: true,
        amount: true,
        currency: true
      }
    });
    if (!existing) {
      return { ok: false, error: 'Gasto no encontrado' };
    }
    if (existing.settlementId) {
      return {
        ok: false,
        error: 'Este gasto ya forma parte de un tramo consolidado y no puede eliminarse'
      };
    }
    if (existing.createdById !== user.id && member.role !== 'ADMIN') {
      return {
        ok: false,
        error: 'Solo quien cargó el gasto o el administrador puede eliminarlo'
      };
    }

    const label =
      existing.title || `${existing.currency} ${toNum(existing.amount).toFixed(2)}`;

    await prisma.$transaction(async (tx) => {
      await tx.expense.update({
        where: { id: expenseId },
        data: { deletedAt: new Date(), updatedById: user.id }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'EXPENSE_DELETED',
        entityType: 'Expense',
        entityId: expenseId,
        summary: `Eliminó "${label}"`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo eliminar el gasto');
  }
}

export async function duplicateExpenseAction(
  tripId: string,
  expenseId: string
): Promise<ActionResult<{ expenseId: string }>> {
  try {
    const { user, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, tripId, deletedAt: null },
      include: { payers: true, splits: true }
    });
    if (!existing) {
      return { ok: false, error: 'Gasto no encontrado' };
    }

    const res = await createExpenseIdempotent({
      trip,
      actorUser: user,
      input: {
        title: existing.title ? `${existing.title} (copia)` : null,
        categoryId: existing.categoryId,
        location: existing.location,
        notes: existing.notes,
        amount: toNum(existing.amount),
        currency: existing.currency,
        fxRateToBase: toNum(existing.fxRateToBase),
        fxSource: existing.fxSource,
        splitType: existing.splitType,
        occurredAt: new Date().toISOString(),
        payers: existing.payers.map((p) => ({
          memberId: p.memberId,
          amount: toNum(p.amount)
        })),
        splits: existing.splits.map((s) => ({
          memberId: s.memberId,
          amount: toNum(s.amount),
          percentage: s.percentage !== null ? toNum(s.percentage) : undefined,
          shares: s.shares !== null ? toNum(s.shares) : undefined
        }))
      }
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    revalidateTrip(tripId);
    return { ok: true, data: { expenseId: res.expenseId } };
  } catch (err) {
    return handleActionError(err, 'No se pudo duplicar el gasto');
  }
}

const updateFxSchema = z.object({
  fxRateToBase: z.number().finite().positive()
});

export async function updateExpenseFxAction(
  tripId: string,
  expenseId: string,
  rawInput: unknown
): Promise<ActionResult> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const parsed = updateFxSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Cotización inválida' };
    }

    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, tripId, deletedAt: null },
      include: { payers: true, splits: true }
    });
    if (!existing) {
      return { ok: false, error: 'Gasto no encontrado' };
    }
    if (existing.settlementId) {
      return {
        ok: false,
        error: 'Este gasto ya forma parte de un tramo consolidado'
      };
    }
    if (existing.createdById !== user.id && member.role !== 'ADMIN') {
      return {
        ok: false,
        error: 'Solo quien cargó el gasto o el administrador puede cambiar la cotización'
      };
    }
    if (existing.currency.toUpperCase() === trip.baseCurrency.toUpperCase()) {
      return { ok: false, error: 'El gasto ya está en la moneda base del viaje' };
    }

    const newRate = parsed.data.fxRateToBase;
    const newBaseTotalCents = toCents(toNum(existing.amount) * newRate);
    if (newBaseTotalCents <= 0) {
      return { ok: false, error: 'El monto convertido debe ser mayor a 0' };
    }

    const payerBaseMap = allocateByWeights(
      newBaseTotalCents,
      existing.payers.map((p) => ({ id: p.id, weight: toCents(toNum(p.amount)) }))
    );
    const splitBaseMap = allocateByWeights(
      newBaseTotalCents,
      existing.splits.map((s) => ({ id: s.id, weight: toCents(toNum(s.amount)) }))
    );

    await prisma.$transaction(async (tx) => {
      await tx.expense.update({
        where: { id: expenseId },
        data: {
          fxRateToBase: newRate,
          baseAmount: fromCents(newBaseTotalCents),
          fxSource: 'MANUAL',
          updatedById: user.id
        }
      });
      for (const p of existing.payers) {
        await tx.expensePayer.update({
          where: { id: p.id },
          data: { baseAmount: fromCents(payerBaseMap.get(p.id) ?? 0) }
        });
      }
      for (const s of existing.splits) {
        await tx.expenseSplit.update({
          where: { id: s.id },
          data: { baseAmount: fromCents(splitBaseMap.get(s.id) ?? 0) }
        });
      }
      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'EXPENSE_FX_UPDATED',
        entityType: 'Expense',
        entityId: expenseId,
        summary: `Actualizó cotización de ${existing.currency} a ${newRate}`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo actualizar la cotización');
  }
}

// ---------------------------------------------------------------------------
// Trip Settings, Categories & Bulk FX
// ---------------------------------------------------------------------------

const tripSettingsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  allowedCurrencies: z.array(z.string().trim().min(3).max(8)).min(1).optional(),
  arsRateSource: z.enum(['bolsa', 'oficial', 'blue', 'tarjeta', 'cripto']).optional(),
  fixedFxRates: z.record(z.string(), z.number().finite().positive()).optional(),
  requireReceiverConfirm: z.boolean().optional(),
  budgetPerPerson: z.number().finite().positive().nullable().optional()
});

export async function updateTripSettingsAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const parsed = tripSettingsSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Configuración inválida'
      };
    }

    const input = parsed.data;
    const nextStart = input.startDate ?? trip.startDate.toISOString().slice(0, 10);
    const nextEnd = input.endDate ?? trip.endDate.toISOString().slice(0, 10);
    if (nextEnd < nextStart) {
      return {
        ok: false,
        error: 'La fecha de fin no puede ser anterior a la de inicio'
      };
    }

    const allowedCurrencies = input.allowedCurrencies
      ? Array.from(
          new Set([
            trip.baseCurrency,
            ...input.allowedCurrencies.map((c) => c.toUpperCase())
          ])
        )
      : undefined;

    const fixedFxRates = input.fixedFxRates
      ? Object.fromEntries(
          Object.entries(input.fixedFxRates)
            .filter(([code]) => code.toUpperCase() !== trip.baseCurrency.toUpperCase())
            .map(([code, val]) => [code.toUpperCase(), val])
        )
      : undefined;

    await prisma.$transaction(async (tx) => {
      await tx.trip.update({
        where: { id: tripId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.startDate !== undefined
            ? { startDate: new Date(`${input.startDate}T00:00:00.000Z`) }
            : {}),
          ...(input.endDate !== undefined
            ? { endDate: new Date(`${input.endDate}T00:00:00.000Z`) }
            : {}),
          ...(allowedCurrencies !== undefined ? { allowedCurrencies } : {}),
          ...(input.arsRateSource !== undefined
            ? { arsRateSource: input.arsRateSource }
            : {}),
          ...(fixedFxRates !== undefined
            ? { fixedFxRates: fixedFxRates as Prisma.InputJsonValue }
            : {}),
          ...(input.requireReceiverConfirm !== undefined
            ? { requireReceiverConfirm: input.requireReceiverConfirm }
            : {}),
          ...(input.budgetPerPerson !== undefined
            ? { budgetPerPerson: input.budgetPerPerson }
            : {})
        }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'TRIP_SETTINGS_UPDATED',
        entityType: 'Trip',
        entityId: tripId,
        summary: 'Actualizó la configuración del viaje'
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo actualizar la configuración');
  }
}

const categorySchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, 'Ingresá un nombre').max(40),
  icon: z.string().trim().min(1).max(32).default('tag'),
  color: z.string().trim().min(4).max(16).default('#4B5842'),
  sortOrder: z.number().int().min(0).optional()
});

export async function upsertCategoryAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const parsed = categorySchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Categoría inválida'
      };
    }

    const input = parsed.data;
    if (input.id) {
      const existing = await prisma.tripCategory.findFirst({
        where: { id: input.id, tripId }
      });
      if (!existing) {
        return { ok: false, error: 'Categoría no encontrada' };
      }

      const updated = await prisma.tripCategory.update({
        where: { id: input.id },
        data: {
          name: input.name,
          icon: input.icon,
          color: input.color,
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          isArchived: false
        },
        select: { id: true }
      });

      revalidateTrip(tripId);
      return { ok: true, data: { id: updated.id } };
    }

    const count = await prisma.tripCategory.count({
      where: { tripId, isArchived: false }
    });
    if (count >= MAX_CATEGORIES_PER_TRIP) {
      return {
        ok: false,
        error: `Podés tener hasta ${MAX_CATEGORIES_PER_TRIP} categorías activas`
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      const cat = await tx.tripCategory.create({
        data: {
          tripId,
          name: input.name,
          icon: input.icon,
          color: input.color,
          sortOrder: input.sortOrder ?? count
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'CATEGORY_CREATED',
        entityType: 'TripCategory',
        entityId: cat.id,
        summary: `Agregó la categoría "${input.name}"`
      });

      return cat;
    });

    revalidateTrip(tripId);
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      return { ok: false, error: 'Ya existe una categoría con ese nombre' };
    }
    return handleActionError(err, 'No se pudo guardar la categoría');
  }
}

export async function archiveCategoryAction(
  tripId: string,
  categoryId: string
): Promise<ActionResult> {
  try {
    const { trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const existing = await prisma.tripCategory.findFirst({
      where: { id: categoryId, tripId }
    });
    if (!existing) {
      return { ok: false, error: 'Categoría no encontrada' };
    }

    await prisma.tripCategory.update({
      where: { id: categoryId },
      data: { isArchived: true }
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo archivar la categoría');
  }
}

export async function recalculateOpenFxAction(
  tripId: string,
  options?: { useFixedOverrides?: boolean }
): Promise<ActionResult<{ updatedCount: number }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const fixedFx = normalizeFixedFx(trip.fixedFxRates);
    const fx = await getRatesToBase(
      trip.baseCurrency,
      trip.arsRateSource,
      options?.useFixedOverrides === false ? undefined : fixedFx
    );

    const openExpenses = await prisma.expense.findMany({
      where: {
        tripId,
        settlementId: null,
        deletedAt: null,
        currency: { not: trip.baseCurrency }
      },
      include: { payers: true, splits: true }
    });

    let updatedCount = 0;

    await prisma.$transaction(async (tx) => {
      for (const exp of openExpenses) {
        const cur = exp.currency.toUpperCase();
        const nextRate = fx.rates[cur];
        if (!nextRate || nextRate <= 0) continue;

        const nextSource: FxSource =
          fx.sources[cur] === 'FIXED' ? 'FIXED' : 'API';
        const newBaseTotalCents = toCents(toNum(exp.amount) * nextRate);
        if (newBaseTotalCents <= 0) continue;

        const payerBaseMap = allocateByWeights(
          newBaseTotalCents,
          exp.payers.map((p) => ({ id: p.id, weight: toCents(toNum(p.amount)) }))
        );
        const splitBaseMap = allocateByWeights(
          newBaseTotalCents,
          exp.splits.map((s) => ({ id: s.id, weight: toCents(toNum(s.amount)) }))
        );

        await tx.expense.update({
          where: { id: exp.id },
          data: {
            fxRateToBase: nextRate,
            baseAmount: fromCents(newBaseTotalCents),
            fxSource: nextSource,
            updatedById: user.id
          }
        });
        for (const p of exp.payers) {
          await tx.expensePayer.update({
            where: { id: p.id },
            data: { baseAmount: fromCents(payerBaseMap.get(p.id) ?? 0) }
          });
        }
        for (const s of exp.splits) {
          await tx.expenseSplit.update({
            where: { id: s.id },
            data: { baseAmount: fromCents(splitBaseMap.get(s.id) ?? 0) }
          });
        }
        updatedCount++;
      }

      if (updatedCount > 0) {
        await recordAuditLog(tx, {
          tripId,
          actorUserId: user.id,
          actorName: actorDisplayName(user),
          action: 'EXPENSES_FX_RECALCULATED',
          entityType: 'Trip',
          entityId: tripId,
          summary: `Recalculó la cotización de ${updatedCount} gastos abiertos`
        });
      }
    });

    revalidateTrip(tripId);
    return { ok: true, data: { updatedCount } };
  } catch (err) {
    return handleActionError(err, 'No se pudieron recalcular las cotizaciones');
  }
}

// ---------------------------------------------------------------------------
// Members & Payment Preferences
// ---------------------------------------------------------------------------

const ghostMemberSchema = z.object({
  displayName: z.string().trim().min(1, 'Ingresá un nombre').max(80)
});

export async function createGhostMemberAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult<{ memberId: string }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const parsed = ghostMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Nombre inválido'
      };
    }

    const memberId = await prisma.$transaction(async (tx) => {
      const count = await tx.tripMember.count({ where: { tripId } });
      if (count >= MAX_TRIP_MEMBERS) {
        throw new PermissionError(
          `El viaje ya alcanzó el límite de ${MAX_TRIP_MEMBERS} participantes`,
          400
        );
      }

      const created = await tx.tripMember.create({
        data: {
          tripId,
          displayName: parsed.data.displayName,
          role: 'MEMBER',
          status: 'GHOST'
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'GHOST_MEMBER_ADDED',
        entityType: 'TripMember',
        entityId: created.id,
        summary: `Agregó al participante "${parsed.data.displayName}"`
      });

      return created.id;
    });

    revalidateTrip(tripId);
    return { ok: true, data: { memberId } };
  } catch (err) {
    return handleActionError(err, 'No se pudo agregar el participante');
  }
}

export async function removeMemberAction(
  tripId: string,
  memberId: string
): Promise<ActionResult> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const target = await prisma.tripMember.findFirst({
      where: { id: memberId, tripId },
      select: { id: true, displayName: true, role: true, userId: true }
    });
    if (!target) {
      return { ok: false, error: 'Participante no encontrado' };
    }
    if (target.role === 'ADMIN' && target.userId === user.id) {
      return { ok: false, error: 'No podés eliminarte como administrador' };
    }

    const [payers, splits, outT, inT] = await Promise.all([
      prisma.expensePayer.count({
        where: { memberId, expense: { deletedAt: null } }
      }),
      prisma.expenseSplit.count({
        where: { memberId, expense: { deletedAt: null } }
      }),
      prisma.settlementTransfer.count({ where: { fromMemberId: memberId } }),
      prisma.settlementTransfer.count({ where: { toMemberId: memberId } })
    ]);

    if (payers > 0 || splits > 0 || outT > 0 || inT > 0) {
      return {
        ok: false,
        error:
          'No se puede eliminar este participante porque tiene gastos o transferencias asociadas'
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.tripInvitation.updateMany({
        where: { memberId, status: 'PENDING' },
        data: { status: 'REVOKED' }
      });
      await tx.tripMember.delete({ where: { id: memberId } });
      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'MEMBER_REMOVED',
        entityType: 'TripMember',
        entityId: memberId,
        summary: `Quitó a "${target.displayName}" del viaje`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo quitar al participante');
  }
}

const myTripPaymentSchema = z.object({
  paymentProfileId: z.string().min(1).nullable().optional(),
  customPaymentDetails: z.string().trim().max(1000).nullable().optional()
});

export async function updateMyTripPaymentAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const parsed = myTripPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Datos de cobro inválidos' };
    }

    if (parsed.data.paymentProfileId) {
      const owns = await prisma.paymentProfile.findFirst({
        where: { id: parsed.data.paymentProfileId, userId: user.id },
        select: { id: true }
      });
      if (!owns) {
        return { ok: false, error: 'Perfil de cobro inválido' };
      }
    }

    await prisma.tripMember.update({
      where: { id: member.id },
      data: {
        paymentProfileId: parsed.data.paymentProfileId ?? null,
        customPaymentDetails: parsed.data.customPaymentDetails?.trim() || null
      }
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudieron actualizar tus datos de cobro');
  }
}

// ---------------------------------------------------------------------------
// Invitations (email) & Invite Links
// ---------------------------------------------------------------------------

const inviteByEmailSchema = z.object({
  email: z.string().trim().email('Ingresá un correo electrónico válido').max(255),
  displayName: z.string().trim().max(80).optional()
});

export async function inviteByEmailAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult<{ invitationId: string; emailSent: boolean }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const limit = checkRateLimit(
      `invite:${user.id}`,
      RATE_LIMITS.invite.max,
      RATE_LIMITS.invite.windowMs
    );
    if (!limit.allowed) {
      return {
        ok: false,
        error: 'Demasiadas invitaciones en poco tiempo. Esperá un momento.'
      };
    }

    const parsed = inviteByEmailSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Email inválido'
      };
    }

    const email = parsed.data.email.toLowerCase();
    const displayName =
      parsed.data.displayName?.trim() || email.split('@')[0].slice(0, 80);

    const alreadyActive = await prisma.tripMember.findFirst({
      where: {
        tripId,
        status: 'ACTIVE',
        OR: [
          { invitedEmail: email },
          { user: { email } }
        ]
      },
      select: { id: true }
    });
    if (alreadyActive) {
      return { ok: false, error: 'Esa persona ya participa activamente del viaje' };
    }

    const existingPending = await prisma.tripInvitation.findFirst({
      where: { tripId, email, status: 'PENDING' },
      select: { id: true }
    });
    if (existingPending) {
      return {
        ok: false,
        error: 'Ya hay una invitación pendiente para ese correo'
      };
    }

    const rawToken = generateOpaqueToken(24);
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    const invitation = await prisma.$transaction(async (tx) => {
      const count = await tx.tripMember.count({ where: { tripId } });
      if (count >= MAX_TRIP_MEMBERS) {
        throw new PermissionError(
          `El viaje ya alcanzó el límite de ${MAX_TRIP_MEMBERS} participantes`,
          400
        );
      }

      const placeholder = await tx.tripMember.create({
        data: {
          tripId,
          invitedEmail: email,
          displayName,
          role: 'MEMBER',
          status: 'PENDING_INVITE'
        },
        select: { id: true }
      });

      const inv = await tx.tripInvitation.create({
        data: {
          tripId,
          memberId: placeholder.id,
          email,
          tokenHash,
          status: 'PENDING',
          invitedById: user.id,
          expiresAt
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'INVITATION_SENT',
        entityType: 'TripInvitation',
        entityId: inv.id,
        summary: `Invitó a ${displayName} por email`
      });

      return inv;
    });

    const emailRes = await sendTripInviteEmail({
      to: email,
      inviterName: actorDisplayName(user),
      tripName: trip.name,
      startDateLabel: formatDateShort(trip.startDate.toISOString().slice(0, 10)),
      endDateLabel: formatDateShort(trip.endDate.toISOString().slice(0, 10)),
      inviteUrl: `${APP_BASE_URL}/invitar/${rawToken}`,
      inviteToken: rawToken,
      expiresAtIso: expiresAt.toISOString(),
      idempotencyKey: `gastos-invite-${invitation.id}`
    });

    revalidateTrip(tripId);
    return { ok: true, data: { invitationId: invitation.id, emailSent: emailRes.ok } };
  } catch (err) {
    return handleActionError(err, 'No se pudo enviar la invitación');
  }
}

export async function revokeInvitationAction(
  tripId: string,
  invitationId: string
): Promise<ActionResult> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const inv = await prisma.tripInvitation.findFirst({
      where: { id: invitationId, tripId }
    });
    if (!inv) {
      return { ok: false, error: 'Invitación no encontrada' };
    }
    if (inv.status !== 'PENDING') {
      return { ok: false, error: 'La invitación ya no está pendiente' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.tripInvitation.update({
        where: { id: invitationId },
        data: { status: 'REVOKED' }
      });

      if (inv.memberId) {
        const [payers, splits, outT, inT] = await Promise.all([
          tx.expensePayer.count({ where: { memberId: inv.memberId } }),
          tx.expenseSplit.count({ where: { memberId: inv.memberId } }),
          tx.settlementTransfer.count({ where: { fromMemberId: inv.memberId } }),
          tx.settlementTransfer.count({ where: { toMemberId: inv.memberId } })
        ]);
        if (payers === 0 && splits === 0 && outT === 0 && inT === 0) {
          await tx.tripMember.deleteMany({
            where: { id: inv.memberId, status: 'PENDING_INVITE' }
          });
        } else {
          await tx.tripMember.updateMany({
            where: { id: inv.memberId, status: 'PENDING_INVITE' },
            data: { status: 'GHOST', invitedEmail: null }
          });
        }
      }

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'INVITATION_REVOKED',
        entityType: 'TripInvitation',
        entityId: invitationId,
        summary: 'Revocó una invitación pendiente'
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo revocar la invitación');
  }
}

const linkGhostEmailSchema = z.object({
  email: z.string().trim().email('Ingresá un correo electrónico válido').max(255)
});

export async function linkGhostMemberByEmailAction(
  tripId: string,
  memberId: string,
  rawInput: unknown
): Promise<ActionResult<{ invitationId: string; emailSent: boolean }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const limit = checkRateLimit(
      `invite:${user.id}`,
      RATE_LIMITS.invite.max,
      RATE_LIMITS.invite.windowMs
    );
    if (!limit.allowed) {
      return {
        ok: false,
        error: 'Demasiadas invitaciones en poco tiempo. Esperá un momento.'
      };
    }

    const parsed = linkGhostEmailSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Email inválido'
      };
    }

    const email = parsed.data.email.toLowerCase();

    const member = await prisma.tripMember.findFirst({
      where: { id: memberId, tripId }
    });
    if (!member || member.status !== 'GHOST' || member.userId !== null) {
      return {
        ok: false,
        error: 'Solo podés vincular un participante sin cuenta'
      };
    }

    const alreadyActive = await prisma.tripMember.findFirst({
      where: {
        tripId,
        status: 'ACTIVE',
        OR: [{ invitedEmail: email }, { user: { email } }]
      },
      select: { id: true }
    });
    if (alreadyActive) {
      return {
        ok: false,
        error:
          'Ese correo ya participa del viaje. Podés transferir los gastos directamente a su cuenta.'
      };
    }

    const existingPending = await prisma.tripInvitation.findFirst({
      where: { tripId, email, status: 'PENDING' },
      select: { id: true }
    });
    if (existingPending) {
      return {
        ok: false,
        error: 'Ya hay una invitación pendiente para ese correo'
      };
    }

    const rawToken = generateOpaqueToken(24);
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    const invitation = await prisma.$transaction(async (tx) => {
      await tx.tripMember.update({
        where: { id: memberId },
        data: {
          status: 'PENDING_INVITE',
          invitedEmail: email
        }
      });

      const inv = await tx.tripInvitation.create({
        data: {
          tripId,
          memberId,
          email,
          tokenHash,
          status: 'PENDING',
          invitedById: user.id,
          expiresAt
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'GHOST_LINK_INVITED',
        entityType: 'TripInvitation',
        entityId: inv.id,
        summary: `Invitó a ${email} para vincular con ${member.displayName}`
      });

      return inv;
    });

    const emailRes = await sendTripInviteEmail({
      to: email,
      inviterName: actorDisplayName(user),
      tripName: trip.name,
      startDateLabel: formatDateShort(trip.startDate.toISOString().slice(0, 10)),
      endDateLabel: formatDateShort(trip.endDate.toISOString().slice(0, 10)),
      inviteUrl: `${APP_BASE_URL}/invitar/${rawToken}`,
      inviteToken: rawToken,
      expiresAtIso: expiresAt.toISOString(),
      idempotencyKey: `gastos-invite-${invitation.id}`
    });

    revalidateTrip(tripId);
    return { ok: true, data: { invitationId: invitation.id, emailSent: emailRes.ok } };
  } catch (err) {
    return handleActionError(err, 'No se pudo enviar la invitación para vincular');
  }
}

export async function mergeGhostIntoActiveMemberAction(
  tripId: string,
  ghostMemberId: string,
  targetMemberId: string
): Promise<ActionResult> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    if (!ghostMemberId || !targetMemberId || ghostMemberId === targetMemberId) {
      return { ok: false, error: 'Participantes inválidos' };
    }

    await prisma.$transaction(async (tx) => {
      const [ghost, target] = await Promise.all([
        tx.tripMember.findFirst({ where: { id: ghostMemberId, tripId } }),
        tx.tripMember.findFirst({ where: { id: targetMemberId, tripId } })
      ]);

      if (!ghost || ghost.status !== 'GHOST' || ghost.userId !== null) {
        throw new PermissionError(
          'Solo podés transferir gastos desde un participante sin cuenta',
          400
        );
      }
      if (!target || target.status !== 'ACTIVE') {
        throw new PermissionError(
          'El destinatario debe ser un miembro activo del viaje',
          400
        );
      }

      const directTransfers = await tx.settlementTransfer.findMany({
        where: {
          tripId,
          OR: [
            { fromMemberId: ghost.id, toMemberId: target.id },
            { fromMemberId: target.id, toMemberId: ghost.id }
          ]
        }
      });

      const blocking = directTransfers.some(
        (t) => t.status !== 'CONFIRMED' || t.settlementId !== null
      );
      if (blocking) {
        throw new PermissionError(
          'Primero resolvé las transferencias pendientes o consolidadas entre ambos participantes',
          400
        );
      }

      if (directTransfers.length > 0) {
        await tx.settlementTransfer.deleteMany({
          where: { id: { in: directTransfers.map((t) => t.id) } }
        });
      }

      // Merge ExpensePayer rows
      const ghostPayers = await tx.expensePayer.findMany({
        where: { memberId: ghost.id }
      });
      for (const gp of ghostPayers) {
        const existingTarget = await tx.expensePayer.findUnique({
          where: {
            expenseId_memberId: { expenseId: gp.expenseId, memberId: target.id }
          }
        });
        if (existingTarget) {
          await tx.expensePayer.update({
            where: { id: existingTarget.id },
            data: {
              amount: fromCents(toCents(existingTarget.amount.toNumber()) + toCents(gp.amount.toNumber())),
              baseAmount: fromCents(toCents(existingTarget.baseAmount.toNumber()) + toCents(gp.baseAmount.toNumber()))
            }
          });
          await tx.expensePayer.delete({ where: { id: gp.id } });
        } else {
          await tx.expensePayer.update({
            where: { id: gp.id },
            data: { memberId: target.id }
          });
        }
      }

      // Merge ExpenseSplit rows
      const ghostSplits = await tx.expenseSplit.findMany({
        where: { memberId: ghost.id }
      });
      for (const gs of ghostSplits) {
        const existingTarget = await tx.expenseSplit.findUnique({
          where: {
            expenseId_memberId: { expenseId: gs.expenseId, memberId: target.id }
          }
        });
        if (existingTarget) {
          const pct =
            existingTarget.percentage !== null || gs.percentage !== null
              ? Number(
                  (
                    (existingTarget.percentage?.toNumber() ?? 0) +
                    (gs.percentage?.toNumber() ?? 0)
                  ).toFixed(4)
                )
              : null;
          const shares =
            existingTarget.shares !== null || gs.shares !== null
              ? Number(
                  (
                    (existingTarget.shares?.toNumber() ?? 0) +
                    (gs.shares?.toNumber() ?? 0)
                  ).toFixed(4)
                )
              : null;
          await tx.expenseSplit.update({
            where: { id: existingTarget.id },
            data: {
              amount: fromCents(toCents(existingTarget.amount.toNumber()) + toCents(gs.amount.toNumber())),
              baseAmount: fromCents(toCents(existingTarget.baseAmount.toNumber()) + toCents(gs.baseAmount.toNumber())),
              percentage: pct,
              shares
            }
          });
          await tx.expenseSplit.delete({ where: { id: gs.id } });
        } else {
          await tx.expenseSplit.update({
            where: { id: gs.id },
            data: { memberId: target.id }
          });
        }
      }

      // Reassign remaining transfers
      await tx.settlementTransfer.updateMany({
        where: { tripId, fromMemberId: ghost.id },
        data: { fromMemberId: target.id }
      });
      await tx.settlementTransfer.updateMany({
        where: { tripId, toMemberId: ghost.id },
        data: { toMemberId: target.id }
      });

      // Revoke any pending invitations pointing to the ghost
      await tx.tripInvitation.updateMany({
        where: { tripId, memberId: ghost.id, status: 'PENDING' },
        data: { status: 'REVOKED' }
      });

      await tx.tripMember.delete({ where: { id: ghost.id } });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'GHOST_MERGED',
        entityType: 'TripMember',
        entityId: target.id,
        summary: `Vinculó los gastos de "${ghost.displayName}" con ${target.displayName}`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudieron transferir los gastos');
  }
}

export async function resendInvitationAction(
  tripId: string,
  invitationId: string
): Promise<ActionResult<{ emailSent: boolean }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const limit = checkRateLimit(
      `invite:${user.id}`,
      RATE_LIMITS.invite.max,
      RATE_LIMITS.invite.windowMs
    );
    if (!limit.allowed) {
      return {
        ok: false,
        error: 'Demasiadas invitaciones en poco tiempo. Esperá un momento.'
      };
    }

    const inv = await prisma.tripInvitation.findFirst({
      where: { id: invitationId, tripId, status: 'PENDING' }
    });
    if (!inv) {
      return { ok: false, error: 'Invitación pendiente no encontrada' };
    }

    const rawToken = generateOpaqueToken(24);
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    await prisma.tripInvitation.update({
      where: { id: invitationId },
      data: { tokenHash, expiresAt }
    });

    const emailRes = await sendTripInviteEmail({
      to: inv.email,
      inviterName: actorDisplayName(user),
      tripName: trip.name,
      startDateLabel: formatDateShort(trip.startDate.toISOString().slice(0, 10)),
      endDateLabel: formatDateShort(trip.endDate.toISOString().slice(0, 10)),
      inviteUrl: `${APP_BASE_URL}/invitar/${rawToken}`,
      inviteToken: rawToken,
      expiresAtIso: expiresAt.toISOString(),
      idempotencyKey: `gastos-invite-${inv.id}-${Date.now()}`
    });

    revalidateTrip(tripId);
    return { ok: true, data: { emailSent: emailRes.ok } };
  } catch (err) {
    return handleActionError(err, 'No se pudo reenviar la invitación');
  }
}

const createInviteLinkSchema = z.object({
  maxUses: z.number().int().min(1).max(MAX_TRIP_MEMBERS).nullable().optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional()
});

export async function createInviteLinkAction(
  tripId: string,
  rawInput?: unknown
): Promise<ActionResult<{ id: string; token: string }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const parsed = createInviteLinkSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Parámetros de enlace inválidos' };
    }

    const activeCount = await prisma.tripInviteLink.count({
      where: { tripId, isActive: true }
    });
    if (activeCount >= MAX_ACTIVE_INVITE_LINKS_PER_TRIP) {
      return {
        ok: false,
        error: `Podés tener hasta ${MAX_ACTIVE_INVITE_LINKS_PER_TRIP} enlaces activos`
      };
    }

    const token = generateOpaqueToken(18);
    const expiresAt = parsed.data.expiresInDays
      ? new Date(Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const created = await prisma.tripInviteLink.create({
      data: {
        tripId,
        token,
        maxUses: parsed.data.maxUses ?? null,
        expiresAt,
        createdById: user.id
      },
      select: { id: true, token: true }
    });

    revalidateTrip(tripId);
    return { ok: true, data: created };
  } catch (err) {
    return handleActionError(err, 'No se pudo crear el enlace de invitación');
  }
}

export async function toggleInviteLinkAction(
  tripId: string,
  linkId: string,
  isActive: boolean
): Promise<ActionResult> {
  try {
    const { trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const existing = await prisma.tripInviteLink.findFirst({
      where: { id: linkId, tripId },
      select: { id: true }
    });
    if (!existing) {
      return { ok: false, error: 'Enlace no encontrado' };
    }

    await prisma.tripInviteLink.update({
      where: { id: linkId },
      data: { isActive: Boolean(isActive) }
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo actualizar el enlace');
  }
}

export async function deleteInviteLinkAction(
  tripId: string,
  linkId: string
): Promise<ActionResult> {
  try {
    const { trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    await prisma.tripInviteLink.deleteMany({
      where: { id: linkId, tripId }
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo eliminar el enlace');
  }
}

// ---------------------------------------------------------------------------
// Direct Payments, Settlements & Trip Closure
// ---------------------------------------------------------------------------

const directPaymentSchema = z.object({
  fromMemberId: z.string().min(1),
  toMemberId: z.string().min(1),
  amount: z.number().finite().positive(),
  currency: z.string().trim().min(3).max(8).transform((s) => s.toUpperCase()).optional(),
  fxRateToBase: z.number().finite().positive().optional(),
  notes: z.string().trim().max(240).optional().nullable()
});

export async function recordDirectPaymentAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult<{ transferId: string }>> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const parsed = directPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de pago inválidos'
      };
    }

    const input = parsed.data;
    if (input.fromMemberId === input.toMemberId) {
      return {
        ok: false,
        error: 'El pagador y el receptor deben ser personas distintas'
      };
    }

    const [fromMember, toMember] = await Promise.all([
      prisma.tripMember.findFirst({
        where: { id: input.fromMemberId, tripId },
        select: { id: true, userId: true, status: true, displayName: true }
      }),
      prisma.tripMember.findFirst({
        where: { id: input.toMemberId, tripId },
        select: { id: true, userId: true, status: true, displayName: true }
      })
    ]);

    if (!fromMember || !toMember) {
      return { ok: false, error: 'Participantes inválidos' };
    }

    const isDebtor = fromMember.userId === user.id;
    const isReceiver = toMember.userId === user.id;
    const isAdmin = member.role === 'ADMIN';
    if (!isDebtor && !isReceiver && !isAdmin) {
      return {
        ok: false,
        error: 'Solo los involucrados o el administrador pueden registrar este pago'
      };
    }

    const currency = input.currency ?? trip.baseCurrency;
    let baseAmount = input.amount;
    if (currency !== trip.baseCurrency) {
      const rate = input.fxRateToBase;
      if (!rate || rate <= 0) {
        return {
          ok: false,
          error: `Indicá la cotización de ${currency} a ${trip.baseCurrency}`
        };
      }
      baseAmount = fromCents(toCents(input.amount * rate));
    }

    const initialStatus =
      isReceiver || !trip.requireReceiverConfirm
        ? 'CONFIRMED'
        : 'MARKED_PAID_BY_DEBTOR';
    const now = new Date();

    const created = await prisma.$transaction(async (tx) => {
      const t = await tx.settlementTransfer.create({
        data: {
          tripId,
          settlementId: null,
          fromMemberId: fromMember.id,
          toMemberId: toMember.id,
          amount: fromCents(toCents(input.amount)),
          currency,
          baseAmount: fromCents(toCents(baseAmount)),
          status: initialStatus,
          notes: input.notes?.trim() || null,
          markedPaidAt: now,
          markedPaidById: user.id,
          ...(initialStatus === 'CONFIRMED'
            ? { confirmedAt: now, confirmedById: user.id }
            : {})
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'DIRECT_PAYMENT_RECORDED',
        entityType: 'SettlementTransfer',
        entityId: t.id,
        summary: `Registró pago directo ${fromMember.displayName} → ${toMember.displayName} (${formatMoney(input.amount, currency)})`
      });

      return t;
    });

    revalidateTrip(tripId);
    return { ok: true, data: { transferId: created.id } };
  } catch (err) {
    return handleActionError(err, 'No se pudo registrar el pago directo');
  }
}

const createSettlementSchema = z.object({
  type: z.enum(['PARTIAL', 'FINAL']),
  label: z.string().trim().min(1).max(80).optional(),
  currency: z.string().trim().min(3).max(8).transform((s) => s.toUpperCase()).optional(),
  fxRateFromBase: z.number().finite().positive().optional(),
  fxSource: z.enum(['API', 'MANUAL', 'FIXED', 'IDENTITY']).optional(),
  sendEmails: z.boolean().default(true)
});

export async function createSettlementAction(
  tripId: string,
  rawInput: unknown
): Promise<ActionResult<{ settlementId: string; transferCount: number }>> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    const parsed = createSettlementSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de liquidación inválidos'
      };
    }

    const input = parsed.data;
    const targetCurrency = (input.currency ?? trip.baseCurrency).toUpperCase();
    let fxRateFromBase = 1;
    let fxSource: FxSource = 'IDENTITY';

    if (targetCurrency !== trip.baseCurrency.toUpperCase()) {
      if (input.fxRateFromBase && input.fxRateFromBase > 0) {
        fxRateFromBase = input.fxRateFromBase;
        fxSource = input.fxSource ?? 'MANUAL';
      } else {
        const fx = await getRatesToBase(
          trip.baseCurrency,
          trip.arsRateSource,
          normalizeFixedFx(trip.fixedFxRates)
        );
        const basePerTarget = fx.rates[targetCurrency];
        if (!basePerTarget || basePerTarget <= 0) {
          return {
            ok: false,
            error: `No se pudo obtener la cotización para ${targetCurrency}. Ingresala manualmente.`
          };
        }
        fxRateFromBase = Number((1 / basePerTarget).toFixed(8));
        fxSource = fx.sources[targetCurrency] === 'FIXED' ? 'FIXED' : 'API';
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const [members, openExpenses, directTransfers, prevSettlement] =
        await Promise.all([
          tx.tripMember.findMany({
            where: { tripId },
            include: {
              user: {
                select: {
                  email: true,
                  displayName: true,
                  paymentProfiles: {
                    where: { isDefault: true },
                    take: 1,
                    select: { title: true, emoji: true, details: true }
                  }
                }
              },
              paymentProfile: { select: { title: true, emoji: true, details: true } }
            }
          }),
          tx.expense.findMany({
            where: { tripId, settlementId: null, deletedAt: null },
            include: { payers: true, splits: true }
          }),
          tx.settlementTransfer.findMany({
            where: { tripId, settlementId: null }
          }),
          tx.settlement.findFirst({
            where: { tripId },
            orderBy: { sequenceNumber: 'desc' },
            select: { sequenceNumber: true }
          })
        ]);

      if (openExpenses.length === 0) {
        throw new PermissionError('No hay gastos abiertos para consolidar', 400);
      }

      const memberNames: Record<string, string> = {};
      for (const m of members) memberNames[m.id] = m.displayName;

      const expInputs = openExpenses.map((e) => ({
        payers: e.payers.map((p) => ({
          memberId: p.memberId,
          baseAmount: toNum(p.baseAmount)
        })),
        splits: e.splits.map((s) => ({
          memberId: s.memberId,
          baseAmount: toNum(s.baseAmount)
        }))
      }));

      const transferInputs = directTransfers.map((t) => ({
        fromMemberId: t.fromMemberId,
        toMemberId: t.toMemberId,
        baseAmount: toNum(t.baseAmount),
        status: t.status
      }));

      const openNets = computeMemberNets(
        members.map((m) => ({ memberId: m.id, displayName: m.displayName })),
        expInputs,
        transferInputs
      );
      const beforeEdges = computeBilateralEdges(expInputs, memberNames);
      const afterEdges = simplifyDebts(openNets);

      const sequenceNumber = (prevSettlement?.sequenceNumber ?? 0) + 1;
      const defaultLabel =
        input.type === 'FINAL'
          ? 'Liquidación final'
          : `Tramo ${sequenceNumber}`;
      const label = input.label?.trim() || defaultLabel;

      const isCompletedImmediately = afterEdges.length === 0;

      const settlement = await tx.settlement.create({
        data: {
          tripId,
          sequenceNumber,
          label,
          type: input.type,
          currency: targetCurrency,
          fxRateFromBase,
          fxSource,
          status: isCompletedImmediately ? 'COMPLETED' : 'OPEN',
          completedAt: isCompletedImmediately ? new Date() : null,
          createdById: user.id,
          snapshotJson: {
            beforeEdges,
            afterEdges,
            openNets: openNets.map((n) => ({
              memberId: n.memberId,
              displayName: n.displayName,
              netBase: fromCents(n.netCents)
            }))
          } as unknown as Prisma.InputJsonValue
        },
        select: { id: true, label: true }
      });

      await tx.expense.updateMany({
        where: {
          id: { in: openExpenses.map((e) => e.id) }
        },
        data: {
          settlementId: settlement.id
        }
      });

      const transfersData = afterEdges.map((edge) => {
        const converted =
          targetCurrency === trip.baseCurrency.toUpperCase()
            ? edge.amountBase
            : fromCents(toCents(edge.amountBase * fxRateFromBase));
        return {
          tripId,
          settlementId: settlement.id,
          fromMemberId: edge.fromMemberId,
          toMemberId: edge.toMemberId,
          amount: converted,
          currency: targetCurrency,
          baseAmount: edge.amountBase,
          status: 'PENDING' as const
        };
      });

      if (transfersData.length > 0) {
        await tx.settlementTransfer.createMany({ data: transfersData });
      }

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action:
          input.type === 'FINAL'
            ? 'FINAL_SETTLEMENT_CREATED'
            : 'PARTIAL_SETTLEMENT_CREATED',
        entityType: 'Settlement',
        entityId: settlement.id,
        summary: `Creó "${label}" (${openExpenses.length} gastos → ${afterEdges.length} transferencias)`
      });

      return { settlement, members, afterEdges, transfersData };
    });

    // Best-effort settlement summary emails to active members involved
    if (input.sendEmails && result.afterEdges.length > 0) {
      const memberById = new Map(result.members.map((m) => [m.id, m]));
      const activeInvolved = result.members.filter(
        (m) =>
          m.status === 'ACTIVE' &&
          m.user?.email &&
          result.afterEdges.some(
            (e) => e.fromMemberId === m.id || e.toMemberId === m.id
          )
      );

      await Promise.allSettled(
        activeInvolved.map((m) => {
          const outgoing = result.transfersData
            .filter((t) => t.fromMemberId === m.id)
            .map((t) => {
              const receiver = memberById.get(t.toMemberId);
              const pay = receiver
                ? resolveEffectivePaymentDetails({
                    status: receiver.status,
                    customPaymentDetails: receiver.customPaymentDetails,
                    paymentProfile: receiver.paymentProfile,
                    userDefaultPaymentProfile:
                      receiver.user?.paymentProfiles?.[0] ?? null
                  })
                : { details: null };
              return {
                counterpartyName: receiver?.displayName ?? 'Participante',
                amountLabel: formatMoney(t.amount, t.currency),
                paymentDetails: pay.details
              };
            });

          const incoming = result.transfersData
            .filter((t) => t.toMemberId === m.id)
            .map((t) => ({
              counterpartyName:
                memberById.get(t.fromMemberId)?.displayName ?? 'Participante',
              amountLabel: formatMoney(t.amount, t.currency)
            }));

          return sendSettlementSummaryEmail({
            to: m.user!.email,
            recipientName: m.displayName,
            tripName: trip.name,
            settlementLabel: result.settlement.label,
            isFinal: input.type === 'FINAL',
            currency: targetCurrency,
            outgoing,
            incoming,
            tripUrl: `${APP_BASE_URL}/app/viajes/${tripId}`,
            idempotencyKey: `gastos-settlement-${result.settlement.id}-${m.id}`
          });
        })
      );
    }

    revalidateTrip(tripId);
    return {
      ok: true,
      data: {
        settlementId: result.settlement.id,
        transferCount: result.afterEdges.length
      }
    };
  } catch (err) {
    return handleActionError(err, 'No se pudo generar la liquidación');
  }
}

export async function markTransferPaidAction(
  tripId: string,
  transferId: string
): Promise<ActionResult<{ status: 'MARKED_PAID_BY_DEBTOR' | 'CONFIRMED' }>> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const transfer = await prisma.settlementTransfer.findFirst({
      where: { id: transferId, tripId },
      include: {
        fromMember: { select: { userId: true, status: true, displayName: true } },
        toMember: { select: { displayName: true } }
      }
    });
    if (!transfer) {
      return { ok: false, error: 'Transferencia no encontrada' };
    }
    if (transfer.status === 'CONFIRMED') {
      return { ok: true, data: { status: 'CONFIRMED' } };
    }

    const canMarkPaid =
      transfer.fromMember.userId === user.id ||
      (member.role === 'ADMIN' && transfer.fromMember.status === 'GHOST');
    if (!canMarkPaid) {
      return {
        ok: false,
        error: 'Solo quien debe pagar (o el admin para invitados) puede marcar este pago'
      };
    }

    const nextStatus = trip.requireReceiverConfirm
      ? 'MARKED_PAID_BY_DEBTOR'
      : 'CONFIRMED';
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.settlementTransfer.update({
        where: { id: transferId },
        data: {
          status: nextStatus,
          markedPaidAt: now,
          markedPaidById: user.id,
          ...(nextStatus === 'CONFIRMED'
            ? { confirmedAt: now, confirmedById: user.id }
            : {})
        }
      });

      if (nextStatus === 'CONFIRMED') {
        await maybeCompleteSettlement(tx, transfer.settlementId);
      }

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action:
          nextStatus === 'CONFIRMED'
            ? 'TRANSFER_CONFIRMED'
            : 'TRANSFER_MARKED_PAID',
        entityType: 'SettlementTransfer',
        entityId: transferId,
        summary:
          nextStatus === 'CONFIRMED'
            ? `Marcó y confirmó pago ${transfer.fromMember.displayName} → ${transfer.toMember.displayName}`
            : `Marcó como pagado ${transfer.fromMember.displayName} → ${transfer.toMember.displayName}`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: { status: nextStatus } };
  } catch (err) {
    return handleActionError(err, 'No se pudo marcar el pago');
  }
}

export async function confirmTransferReceivedAction(
  tripId: string,
  transferId: string
): Promise<ActionResult> {
  try {
    const { user, member, trip } = await requireActiveMember(tripId);
    requireTripOpen(trip);

    const transfer = await prisma.settlementTransfer.findFirst({
      where: { id: transferId, tripId },
      include: {
        fromMember: { select: { displayName: true } },
        toMember: { select: { userId: true, status: true, displayName: true } }
      }
    });
    if (!transfer) {
      return { ok: false, error: 'Transferencia no encontrada' };
    }
    if (transfer.status === 'CONFIRMED') {
      return { ok: true, data: undefined };
    }

    const canConfirm =
      transfer.toMember.userId === user.id ||
      (member.role === 'ADMIN' && transfer.toMember.status === 'GHOST');
    if (!canConfirm) {
      return {
        ok: false,
        error: 'Solo quien recibe (o el admin para invitados) puede confirmar el cobro'
      };
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.settlementTransfer.update({
        where: { id: transferId },
        data: {
          status: 'CONFIRMED',
          ...(transfer.markedPaidAt
            ? {}
            : { markedPaidAt: now, markedPaidById: user.id }),
          confirmedAt: now,
          confirmedById: user.id
        }
      });

      await maybeCompleteSettlement(tx, transfer.settlementId);

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'TRANSFER_CONFIRMED',
        entityType: 'SettlementTransfer',
        entityId: transferId,
        summary: `Confirmó cobro ${transfer.fromMember.displayName} → ${transfer.toMember.displayName}`
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo confirmar el cobro');
  }
}

export async function closeTripAction(tripId: string): Promise<ActionResult> {
  try {
    const { user, trip } = await requireTripAdmin(tripId);
    requireTripOpen(trip);

    await prisma.$transaction(async (tx) => {
      const [
        openExpenseCount,
        unconfirmedCount,
        members,
        allExpenses,
        allTransfers
      ] = await Promise.all([
        tx.expense.count({
          where: { tripId, settlementId: null, deletedAt: null }
        }),
        tx.settlementTransfer.count({
          where: { tripId, status: { not: 'CONFIRMED' } }
        }),
        tx.tripMember.findMany({
          where: { tripId },
          select: { id: true, displayName: true }
        }),
        tx.expense.findMany({
          where: { tripId, deletedAt: null },
          include: { payers: true, splits: true }
        }),
        tx.settlementTransfer.findMany({
          where: { tripId }
        })
      ]);

      if (openExpenseCount > 0) {
        throw new PermissionError(
          `Todavía hay ${openExpenseCount} gastos sin consolidar. Generá la liquidación final primero.`,
          400
        );
      }

      if (unconfirmedCount > 0) {
        throw new PermissionError(
          `Todavía hay ${unconfirmedCount} transferencias sin confirmar.`,
          400
        );
      }

      const totalNets = computeMemberNets(
        members.map((m) => ({ memberId: m.id, displayName: m.displayName })),
        allExpenses.map((e) => ({
          payers: e.payers.map((p) => ({
            memberId: p.memberId,
            baseAmount: toNum(p.baseAmount)
          })),
          splits: e.splits.map((s) => ({
            memberId: s.memberId,
            baseAmount: toNum(s.baseAmount)
          }))
        })),
        allTransfers.map((t) => ({
          fromMemberId: t.fromMemberId,
          toMemberId: t.toMemberId,
          baseAmount: toNum(t.baseAmount),
          status: t.status
        }))
      );

      const nonZero = totalNets.find((n) => Math.abs(n.netCents) > 0);
      if (nonZero) {
        throw new PermissionError(
          `Todavía hay saldos pendientes (${nonZero.displayName}: ${fromCents(nonZero.netCents).toFixed(2)}).`,
          400
        );
      }

      await tx.trip.update({
        where: { id: tripId },
        data: {
          status: 'CLOSED',
          closedAt: new Date(),
          closedById: user.id
        }
      });

      await recordAuditLog(tx, {
        tripId,
        actorUserId: user.id,
        actorName: actorDisplayName(user),
        action: 'TRIP_CLOSED',
        entityType: 'Trip',
        entityId: tripId,
        summary: 'Cerró definitivamente el viaje en modo solo lectura'
      });
    });

    revalidateTrip(tripId);
    return { ok: true, data: undefined };
  } catch (err) {
    return handleActionError(err, 'No se pudo cerrar el viaje');
  }
}

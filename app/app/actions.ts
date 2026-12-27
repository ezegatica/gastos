'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import { DEFAULT_CATEGORIES } from '@/lib/constants';
import { prisma } from '@/lib/db';
import {
  PermissionError,
  requireActiveMember,
  requireAuthUser
} from '@/lib/permissions';
import type { ActionResult } from '@/lib/types';

const createTripSchema = z.object({
  name: z.string().trim().min(2, 'Ingresá un nombre de al menos 2 caracteres').max(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de inicio inválida'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de fin inválida'),
  baseCurrency: z.string().trim().min(3).max(8).transform((s) => s.toUpperCase()),
  allowedCurrencies: z.array(z.string().trim().min(3).max(8)).min(1).optional(),
  arsRateSource: z.enum(['bolsa', 'oficial', 'blue', 'tarjeta', 'cripto']).default('bolsa'),
  requireReceiverConfirm: z.boolean().default(true),
  budgetPerPerson: z.number().finite().positive().nullable().optional(),
  cloneFromTripId: z.string().min(1).nullable().optional()
});

export async function createTripAction(
  rawInput: unknown
): Promise<ActionResult<{ tripId: string }>> {
  try {
    const user = await requireAuthUser();
    const parsed = createTripSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de viaje inválidos'
      };
    }

    const input = parsed.data;
    if (input.endDate < input.startDate) {
      return {
        ok: false,
        error: 'La fecha de fin no puede ser anterior a la de inicio'
      };
    }

    let clonedCategories: Array<{
      name: string;
      icon: string;
      color: string;
      sortOrder: number;
    }> | null = null;
    let allowedCurrencies = Array.from(
      new Set([
        input.baseCurrency,
        ...(input.allowedCurrencies ?? []).map((c) => c.toUpperCase())
      ])
    );

    if (input.cloneFromTripId) {
      await requireActiveMember(input.cloneFromTripId, user.id);
      const sourceTrip = await prisma.trip.findUnique({
        where: { id: input.cloneFromTripId },
        include: {
          categories: {
            where: { isArchived: false },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
          }
        }
      });
      if (sourceTrip) {
        if (!input.allowedCurrencies || input.allowedCurrencies.length === 0) {
          allowedCurrencies = Array.from(
            new Set([input.baseCurrency, ...sourceTrip.allowedCurrencies])
          );
        }
        clonedCategories = sourceTrip.categories.map((c, idx) => ({
          name: c.name,
          icon: c.icon,
          color: c.color,
          sortOrder: idx
        }));
      }
    }

    const categoriesToSeed =
      clonedCategories && clonedCategories.length > 0
        ? clonedCategories
        : DEFAULT_CATEGORIES.map((c, idx) => ({
            name: c.name,
            icon: c.icon,
            color: c.color,
            sortOrder: idx
          }));

    const defaultProfile = await prisma.paymentProfile.findFirst({
      where: { userId: user.id, isDefault: true },
      select: { id: true }
    });

    const displayName = user.displayName ?? user.email.split('@')[0];

    const trip = await prisma.$transaction(async (tx) => {
      const created = await tx.trip.create({
        data: {
          name: input.name,
          startDate: new Date(`${input.startDate}T00:00:00.000Z`),
          endDate: new Date(`${input.endDate}T00:00:00.000Z`),
          baseCurrency: input.baseCurrency,
          allowedCurrencies,
          arsRateSource: input.arsRateSource,
          requireReceiverConfirm: input.requireReceiverConfirm,
          budgetPerPerson: input.budgetPerPerson ?? null,
          createdById: user.id,
          members: {
            create: {
              userId: user.id,
              invitedEmail: user.email,
              displayName: displayName.slice(0, 80),
              role: 'ADMIN',
              status: 'ACTIVE',
              paymentProfileId: defaultProfile?.id ?? null,
              joinedAt: new Date()
            }
          },
          categories: {
            create: categoriesToSeed
          }
        },
        select: { id: true }
      });

      await recordAuditLog(tx, {
        tripId: created.id,
        actorUserId: user.id,
        actorName: displayName,
        action: 'TRIP_CREATED',
        entityType: 'Trip',
        entityId: created.id,
        summary: `Creó el viaje "${input.name}"`
      });

      return created;
    });

    revalidatePath('/app');
    return { ok: true, data: { tripId: trip.id } };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[createTripAction] error:', err);
    return { ok: false, error: 'No se pudo crear el viaje' };
  }
}

const reorderTripsSchema = z.array(z.string().min(1)).max(100);

export async function reorderTripsAction(
  orderedTripIds: string[]
): Promise<ActionResult> {
  try {
    const user = await requireAuthUser();
    const parsed = reorderTripsSchema.safeParse(orderedTripIds);
    if (!parsed.success) {
      return { ok: false, error: 'Orden de viajes inválido' };
    }

    await prisma.$transaction(
      parsed.data.map((tripId, index) =>
        prisma.tripMember.updateMany({
          where: {
            tripId,
            userId: user.id,
            status: 'ACTIVE'
          },
          data: {
            homeSortOrder: index
          }
        })
      )
    );

    revalidatePath('/app');
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[reorderTripsAction] error:', err);
    return { ok: false, error: 'No se pudo guardar el orden' };
  }
}

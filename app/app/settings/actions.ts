'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { MAX_PAYMENT_PROFILES_PER_USER } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { PermissionError, requireAuthUser } from '@/lib/permissions';
import type { ActionResult, SerializedPaymentProfile } from '@/lib/types';

async function applyDefaultProfileToActiveTrips(
  tx: Prisma.TransactionClient,
  userId: string,
  profileId: string
) {
  await tx.tripMember.updateMany({
    where: {
      userId,
      status: 'ACTIVE',
      trip: { status: 'ACTIVE' }
    },
    data: {
      paymentProfileId: profileId,
      customPaymentDetails: null
    }
  });
}

function revalidatePaymentPaths() {
  revalidatePath('/app/settings');
  revalidatePath('/app');
  revalidatePath('/app/viajes', 'layout');
}

const profileSchema = z.object({
  title: z.string().trim().min(1, 'Ingresá un nombre para este perfil').max(60),
  emoji: z.string().trim().min(1).max(16).default('🏦'),
  details: z.string().trim().min(1, 'Ingresá los datos de cobro (alias, CBU, etc.)').max(1000),
  isDefault: z.boolean().optional()
});

function serializeProfile(p: {
  id: string;
  title: string;
  emoji: string;
  details: string;
  isDefault: boolean;
  sortOrder: number;
}): SerializedPaymentProfile {
  return {
    id: p.id,
    title: p.title,
    emoji: p.emoji,
    details: p.details,
    isDefault: p.isDefault,
    sortOrder: p.sortOrder
  };
}

export async function createPaymentProfileAction(
  rawInput: unknown
): Promise<ActionResult<SerializedPaymentProfile>> {
  try {
    const user = await requireAuthUser();
    const parsed = profileSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de perfil inválidos'
      };
    }

    const count = await prisma.paymentProfile.count({
      where: { userId: user.id }
    });
    if (count >= MAX_PAYMENT_PROFILES_PER_USER) {
      return {
        ok: false,
        error: `Podés tener hasta ${MAX_PAYMENT_PROFILES_PER_USER} perfiles de cobro`
      };
    }

    const shouldBeDefault = Boolean(parsed.data.isDefault) || count === 0;

    const created = await prisma.$transaction(async (tx) => {
      if (shouldBeDefault) {
        await tx.paymentProfile.updateMany({
          where: { userId: user.id, isDefault: true },
          data: { isDefault: false }
        });
      }
      const created = await tx.paymentProfile.create({
        data: {
          userId: user.id,
          title: parsed.data.title,
          emoji: parsed.data.emoji,
          details: parsed.data.details,
          isDefault: shouldBeDefault,
          sortOrder: count
        }
      });
      if (shouldBeDefault) {
        await applyDefaultProfileToActiveTrips(tx, user.id, created.id);
      }
      return created;
    });

    revalidatePaymentPaths();
    return { ok: true, data: serializeProfile(created) };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[createPaymentProfileAction] error:', err);
    return { ok: false, error: 'No se pudo crear el perfil de cobro' };
  }
}

export async function updatePaymentProfileAction(
  profileId: string,
  rawInput: unknown
): Promise<ActionResult<SerializedPaymentProfile>> {
  try {
    const user = await requireAuthUser();
    const parsed = profileSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Datos de perfil inválidos'
      };
    }

    const existing = await prisma.paymentProfile.findFirst({
      where: { id: profileId, userId: user.id }
    });
    if (!existing) {
      return { ok: false, error: 'Perfil no encontrado' };
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.data.isDefault) {
        await tx.paymentProfile.updateMany({
          where: { userId: user.id, isDefault: true },
          data: { isDefault: false }
        });
      }
      const updated = await tx.paymentProfile.update({
        where: { id: profileId },
        data: {
          title: parsed.data.title,
          emoji: parsed.data.emoji,
          details: parsed.data.details,
          ...(parsed.data.isDefault !== undefined
            ? { isDefault: parsed.data.isDefault }
            : {})
        }
      });
      if (parsed.data.isDefault) {
        await applyDefaultProfileToActiveTrips(tx, user.id, updated.id);
      }
      return updated;
    });

    revalidatePaymentPaths();
    return { ok: true, data: serializeProfile(updated) };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[updatePaymentProfileAction] error:', err);
    return { ok: false, error: 'No se pudo actualizar el perfil de cobro' };
  }
}

export async function deletePaymentProfileAction(
  profileId: string
): Promise<ActionResult> {
  try {
    const user = await requireAuthUser();
    const existing = await prisma.paymentProfile.findFirst({
      where: { id: profileId, userId: user.id }
    });
    if (!existing) {
      return { ok: false, error: 'Perfil no encontrado' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.paymentProfile.delete({ where: { id: profileId } });
      if (existing.isDefault) {
        const next = await tx.paymentProfile.findFirst({
          where: { userId: user.id },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: { id: true }
        });
        if (next) {
          await tx.paymentProfile.update({
            where: { id: next.id },
            data: { isDefault: true }
          });
          await tx.tripMember.updateMany({
            where: {
              userId: user.id,
              status: 'ACTIVE',
              trip: { status: 'ACTIVE' },
              paymentProfileId: null,
              customPaymentDetails: null
            },
            data: {
              paymentProfileId: next.id
            }
          });
        }
      }
    });

    revalidatePaymentPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[deletePaymentProfileAction] error:', err);
    return { ok: false, error: 'No se pudo eliminar el perfil de cobro' };
  }
}

export async function setDefaultPaymentProfileAction(
  profileId: string
): Promise<ActionResult> {
  try {
    const user = await requireAuthUser();
    const existing = await prisma.paymentProfile.findFirst({
      where: { id: profileId, userId: user.id }
    });
    if (!existing) {
      return { ok: false, error: 'Perfil no encontrado' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.paymentProfile.updateMany({
        where: { userId: user.id, isDefault: true },
        data: { isDefault: false }
      });
      await tx.paymentProfile.update({
        where: { id: profileId },
        data: { isDefault: true }
      });
      await applyDefaultProfileToActiveTrips(tx, user.id, profileId);
    });

    revalidatePaymentPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[setDefaultPaymentProfileAction] error:', err);
    return { ok: false, error: 'No se pudo establecer el perfil predeterminado' };
  }
}

'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import { MAX_TRIP_MEMBERS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { PermissionError, requireAuthUser } from '@/lib/permissions';
import type { ActionResult } from '@/lib/types';

const joinSchema = z.object({
  paymentProfileId: z.string().min(1).nullable().optional(),
  customPaymentDetails: z.string().trim().max(1000).nullable().optional()
});

export async function joinByLinkAction(
  token: string,
  options?: { paymentProfileId?: string | null; customPaymentDetails?: string | null }
): Promise<ActionResult<{ tripId: string }>> {
  try {
    const user = await requireAuthUser();
    if (!token || token.length < 8 || token.length > 256) {
      return { ok: false, error: 'Enlace de invitación inválido' };
    }

    const parsed = joinSchema.safeParse(options ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Datos de cobro inválidos' };
    }

    if (parsed.data.paymentProfileId) {
      const ownsProfile = await prisma.paymentProfile.findFirst({
        where: { id: parsed.data.paymentProfileId, userId: user.id },
        select: { id: true }
      });
      if (!ownsProfile) {
        return { ok: false, error: 'Perfil de cobro inválido' };
      }
    }

    const displayName = (user.displayName ?? user.email.split('@')[0]).slice(0, 80);

    const tripId = await prisma.$transaction(async (tx) => {
      const link = await tx.tripInviteLink.findUnique({
        where: { token },
        include: {
          trip: {
            select: { id: true, status: true, name: true }
          }
        }
      });

      if (!link || !link.isActive) {
        throw new PermissionError('Este enlace de invitación está desactivado', 400);
      }

      if (link.expiresAt && link.expiresAt.getTime() < Date.now()) {
        throw new PermissionError('Este enlace de invitación venció', 400);
      }

      if (link.trip.status === 'CLOSED') {
        throw new PermissionError('El viaje está cerrado en modo solo lectura', 403);
      }

      // Already an active member? Redirect cleanly without consuming a use.
      const existingMember = await tx.tripMember.findUnique({
        where: {
          tripId_userId: { tripId: link.tripId, userId: user.id }
        },
        select: { id: true, status: true }
      });
      if (existingMember && existingMember.status === 'ACTIVE') {
        return link.tripId;
      }

      const memberCount = await tx.tripMember.count({
        where: { tripId: link.tripId }
      });
      if (memberCount >= MAX_TRIP_MEMBERS) {
        throw new PermissionError(
          `El viaje ya alcanzó el límite de ${MAX_TRIP_MEMBERS} participantes`,
          400
        );
      }

      // Atomic conditional increment to prevent race conditions on maxUses
      const incremented = await tx.tripInviteLink.updateMany({
        where: {
          id: link.id,
          isActive: true,
          ...(link.maxUses !== null ? { usesCount: { lt: link.maxUses } } : {})
        },
        data: {
          usesCount: { increment: 1 }
        }
      });

      if (incremented.count === 0) {
        throw new PermissionError('Este enlace ya alcanzó el máximo de usos', 400);
      }

      let paymentProfileId = parsed.data.paymentProfileId ?? null;
      const customPaymentDetails = parsed.data.customPaymentDetails?.trim() || null;

      if (!paymentProfileId && !customPaymentDetails) {
        const defaultProfile = await tx.paymentProfile.findFirst({
          where: { userId: user.id, isDefault: true },
          select: { id: true }
        });
        paymentProfileId = defaultProfile?.id ?? null;
      }

      await tx.tripMember.create({
        data: {
          tripId: link.tripId,
          userId: user.id,
          invitedEmail: user.email.toLowerCase(),
          displayName,
          role: 'MEMBER',
          status: 'ACTIVE',
          paymentProfileId,
          customPaymentDetails,
          joinedAt: new Date()
        }
      });

      await recordAuditLog(tx, {
        tripId: link.tripId,
        actorUserId: user.id,
        actorName: displayName,
        action: 'MEMBER_JOINED_BY_LINK',
        entityType: 'TripMember',
        summary: `${displayName} se unió mediante enlace de invitación`
      });

      return link.tripId;
    });

    revalidatePath('/app');
    revalidatePath(`/app/viajes/${tripId}`);
    return { ok: true, data: { tripId } };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[joinByLinkAction] error:', err);
    return { ok: false, error: 'No se pudo unir al viaje' };
  }
}

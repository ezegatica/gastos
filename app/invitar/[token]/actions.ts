'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import { MAX_TRIP_MEMBERS } from '@/lib/constants';
import { prisma } from '@/lib/db';
import { PermissionError, requireAuthUser } from '@/lib/permissions';
import { hashInviteToken } from '@/lib/trip-queries';
import type { ActionResult } from '@/lib/types';

const acceptSchema = z.object({
  paymentProfileId: z.string().min(1).nullable().optional(),
  customPaymentDetails: z.string().trim().max(1000).nullable().optional()
});

export async function acceptInvitationAction(
  token: string,
  options?: { paymentProfileId?: string | null; customPaymentDetails?: string | null }
): Promise<ActionResult<{ tripId: string }>> {
  try {
    const user = await requireAuthUser();
    if (!token || token.length < 8 || token.length > 256) {
      return { ok: false, error: 'Invitación inválida' };
    }

    const parsed = acceptSchema.safeParse(options ?? {});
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

    const tokenHash = hashInviteToken(token);
    const displayName = (user.displayName ?? user.email.split('@')[0]).slice(0, 80);

    const tripId = await prisma.$transaction(async (tx) => {
      const invite = await tx.tripInvitation.findUnique({
        where: { tokenHash },
        include: {
          trip: {
            select: { id: true, status: true, name: true }
          }
        }
      });

      if (!invite) {
        throw new PermissionError('Invitación no encontrada', 404);
      }

      if (invite.status !== 'PENDING') {
        throw new PermissionError('Esta invitación ya fue utilizada o revocada', 400);
      }

      if (invite.expiresAt.getTime() < Date.now()) {
        await tx.tripInvitation.update({
          where: { id: invite.id },
          data: { status: 'EXPIRED' }
        });
        throw new PermissionError('Esta invitación venció', 400);
      }

      if (invite.trip.status === 'CLOSED') {
        throw new PermissionError('El viaje está cerrado en modo solo lectura', 403);
      }

      // STRICT email match verification
      if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
        throw new PermissionError(
          'Esta invitación fue enviada a otro correo electrónico',
          403
        );
      }

      const existingActive = await tx.tripMember.findUnique({
        where: {
          tripId_userId: { tripId: invite.tripId, userId: user.id }
        },
        select: { id: true, status: true }
      });

      if (existingActive && existingActive.status === 'ACTIVE') {
        await tx.tripInvitation.update({
          where: { id: invite.id },
          data: { status: 'ACCEPTED', respondedAt: new Date() }
        });
        return invite.tripId;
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

      if (invite.memberId) {
        await tx.tripMember.update({
          where: { id: invite.memberId },
          data: {
            userId: user.id,
            displayName,
            invitedEmail: user.email.toLowerCase(),
            status: 'ACTIVE',
            paymentProfileId,
            customPaymentDetails,
            joinedAt: new Date()
          }
        });
      } else {
        const memberCount = await tx.tripMember.count({
          where: { tripId: invite.tripId }
        });
        if (memberCount >= MAX_TRIP_MEMBERS) {
          throw new PermissionError(
            `El viaje ya alcanzó el límite de ${MAX_TRIP_MEMBERS} participantes`,
            400
          );
        }

        await tx.tripMember.create({
          data: {
            tripId: invite.tripId,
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
      }

      await tx.tripInvitation.update({
        where: { id: invite.id },
        data: { status: 'ACCEPTED', respondedAt: new Date() }
      });

      await recordAuditLog(tx, {
        tripId: invite.tripId,
        actorUserId: user.id,
        actorName: displayName,
        action: 'MEMBER_JOINED',
        entityType: 'TripMember',
        summary: `${displayName} aceptó la invitación al viaje`
      });

      return invite.tripId;
    });

    revalidatePath('/app');
    revalidatePath(`/app/viajes/${tripId}`);
    return { ok: true, data: { tripId } };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[acceptInvitationAction] error:', err);
    return { ok: false, error: 'No se pudo aceptar la invitación' };
  }
}

export async function declineInvitationAction(
  token: string
): Promise<ActionResult> {
  try {
    const user = await requireAuthUser();
    if (!token || token.length < 8 || token.length > 256) {
      return { ok: false, error: 'Invitación inválida' };
    }

    const tokenHash = hashInviteToken(token);
    const invite = await prisma.tripInvitation.findUnique({
      where: { tokenHash },
      select: { id: true, tripId: true, memberId: true, email: true, status: true }
    });

    if (!invite) {
      return { ok: false, error: 'Invitación no encontrada' };
    }

    if (invite.status !== 'PENDING') {
      return { ok: false, error: 'Esta invitación ya no está pendiente' };
    }

    if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
      return { ok: false, error: 'Esta invitación corresponde a otro correo' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.tripInvitation.update({
        where: { id: invite.id },
        data: { status: 'DECLINED', respondedAt: new Date() }
      });

      // Remove placeholder member if it has no linked expenses/transfers
      if (invite.memberId) {
        const [payers, splits, outT, inT] = await Promise.all([
          tx.expensePayer.count({ where: { memberId: invite.memberId } }),
          tx.expenseSplit.count({ where: { memberId: invite.memberId } }),
          tx.settlementTransfer.count({ where: { fromMemberId: invite.memberId } }),
          tx.settlementTransfer.count({ where: { toMemberId: invite.memberId } })
        ]);
        if (payers === 0 && splits === 0 && outT === 0 && inT === 0) {
          await tx.tripMember.deleteMany({
            where: { id: invite.memberId, status: 'PENDING_INVITE' }
          });
        } else {
          await tx.tripMember.updateMany({
            where: { id: invite.memberId, status: 'PENDING_INVITE' },
            data: { status: 'GHOST', invitedEmail: null }
          });
        }
      }
    });

    revalidatePath(`/app/viajes/${invite.tripId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof PermissionError) {
      return { ok: false, error: err.message };
    }
    console.error('[declineInvitationAction] error:', err);
    return { ok: false, error: 'No se pudo rechazar la invitación' };
  }
}

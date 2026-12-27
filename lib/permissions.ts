import { ensureDbUser } from './auth';
import { prisma } from './db';
import type { MemberRole, MemberStatus } from './types';

export class PermissionError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'PermissionError';
    this.statusCode = statusCode;
  }
}

export interface PaymentDetailsHolder {
  status: MemberStatus;
  customPaymentDetails?: string | null;
  paymentProfile?: {
    title: string;
    emoji: string;
    details: string;
  } | null;
  userDefaultPaymentProfile?: {
    title: string;
    emoji: string;
    details: string;
  } | null;
}

/**
 * Privacy rule: NEVER expose payment details, title, or emoji for any member
 * whose status is not 'ACTIVE' (i.e. PENDING_INVITE or GHOST).
 */
export function resolveEffectivePaymentDetails(member: PaymentDetailsHolder): {
  details: string | null;
  title: string | null;
  emoji: string | null;
} {
  if (member.status !== 'ACTIVE') {
    return { details: null, title: null, emoji: null };
  }

  const custom = member.customPaymentDetails?.trim();
  if (custom) {
    return {
      details: custom,
      title: member.paymentProfile?.title ?? 'Datos de cobro',
      emoji: member.paymentProfile?.emoji ?? '🏦'
    };
  }

  if (member.paymentProfile?.details?.trim()) {
    return {
      details: member.paymentProfile.details.trim(),
      title: member.paymentProfile.title,
      emoji: member.paymentProfile.emoji
    };
  }

  if (member.userDefaultPaymentProfile?.details?.trim()) {
    return {
      details: member.userDefaultPaymentProfile.details.trim(),
      title: member.userDefaultPaymentProfile.title,
      emoji: member.userDefaultPaymentProfile.emoji
    };
  }

  return { details: null, title: null, emoji: null };
}

/**
 * Privacy rule: only ADMIN or the member themselves may see invitedEmail.
 */
export function canViewInvitedEmail(
  viewerRole: MemberRole,
  viewerUserId: string,
  member: { userId: string | null }
): boolean {
  return viewerRole === 'ADMIN' || member.userId === viewerUserId;
}

export function requireTripOpen(trip: { status: string }): void {
  if (trip.status === 'CLOSED') {
    throw new PermissionError(
      'El viaje está cerrado en modo solo lectura',
      403
    );
  }
}

export async function requireAuthUser() {
  const session = await ensureDbUser();
  if (!session) {
    throw new PermissionError('Debés iniciar sesión para continuar', 401);
  }
  return session.user;
}

export async function requireActiveMember(tripId: string, userId?: string) {
  let effectiveUserId = userId;
  let userRecord = null;

  if (!effectiveUserId) {
    const authUser = await requireAuthUser();
    effectiveUserId = authUser.id;
    userRecord = authUser;
  } else {
    userRecord = await prisma.user.findUnique({ where: { id: effectiveUserId } });
    if (!userRecord) {
      throw new PermissionError('Usuario no encontrado', 401);
    }
  }

  const member = await prisma.tripMember.findUnique({
    where: {
      tripId_userId: {
        tripId,
        userId: effectiveUserId
      }
    },
    include: {
      trip: true
    }
  });

  if (!member || member.status !== 'ACTIVE') {
    throw new PermissionError('No tenés acceso a este viaje', 403);
  }

  return {
    user: userRecord,
    member,
    trip: member.trip
  };
}

export async function requireTripAdmin(tripId: string, userId?: string) {
  const ctx = await requireActiveMember(tripId, userId);
  if (ctx.member.role !== 'ADMIN') {
    throw new PermissionError(
      'Solo el administrador del viaje puede realizar esta acción',
      403
    );
  }
  return ctx;
}

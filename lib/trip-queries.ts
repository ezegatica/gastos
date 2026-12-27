import crypto from 'node:crypto';
import { MAX_TRIP_MEMBERS } from './constants';
import { prisma } from './db';
import { resolveEffectivePaymentDetails, canViewInvitedEmail } from './permissions';
import {
  computeBilateralEdges,
  computeMemberNets,
  fromCents,
  simplifyDebts,
  toCents
} from './settlement-math';
import type {
  DebtEdge,
  MemberNetRow,
  SerializedAuditLog,
  SerializedCategory,
  SerializedExpense,
  SerializedInvitation,
  SerializedInviteLink,
  SerializedMember,
  SerializedPaymentProfile,
  SerializedSettlement,
  SerializedTransfer,
  TripDetailDTO,
  TripSummaryCard
} from './types';

export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function toNum(val: { toNumber: () => number } | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  return typeof val === 'number' ? val : val.toNumber();
}

function toDateStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function computeTripPhase(
  startDateStr: string,
  endDateStr: string,
  status: string,
  todayStr: string
): 'active' | 'upcoming' | 'past' {
  if (status === 'CLOSED') return 'past';
  if (endDateStr < todayStr) return 'past';
  if (startDateStr > todayStr) return 'upcoming';
  return 'active';
}

function normalizeFixedFx(json: unknown): Record<string, number> {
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

export async function getHomeTripsForUser(userId: string): Promise<TripSummaryCard[]> {
  const memberships = await prisma.tripMember.findMany({
    where: {
      userId,
      status: 'ACTIVE'
    },
    include: {
      trip: {
        include: {
          members: {
            select: {
              id: true,
              userId: true,
              displayName: true,
              status: true
            }
          },
          expenses: {
            where: { deletedAt: null },
            select: {
              settlementId: true,
              baseAmount: true,
              payers: {
                select: { memberId: true, baseAmount: true }
              },
              splits: {
                select: { memberId: true, baseAmount: true }
              }
            }
          },
          transfers: {
            select: {
              settlementId: true,
              fromMemberId: true,
              toMemberId: true,
              baseAmount: true,
              status: true
            }
          }
        }
      }
    }
  });

  const todayStr = new Date().toISOString().slice(0, 10);

  const cards: TripSummaryCard[] = memberships.map((membership) => {
    const { trip } = membership;
    const startDate = toDateStr(trip.startDate);
    const endDate = toDateStr(trip.endDate);
    const phase = computeTripPhase(startDate, endDate, trip.status, todayStr);

    const openExpenses = trip.expenses
      .filter((e) => e.settlementId === null)
      .map((e) => ({
        payers: e.payers.map((p) => ({
          memberId: p.memberId,
          baseAmount: toNum(p.baseAmount)
        })),
        splits: e.splits.map((s) => ({
          memberId: s.memberId,
          baseAmount: toNum(s.baseAmount)
        }))
      }));

    const openTransfers = trip.transfers
      .filter((t) => t.settlementId === null)
      .map((t) => ({
        fromMemberId: t.fromMemberId,
        toMemberId: t.toMemberId,
        baseAmount: toNum(t.baseAmount),
        status: t.status
      }));

    const openNets = computeMemberNets(
      trip.members.map((m) => ({ memberId: m.id, displayName: m.displayName })),
      openExpenses,
      openTransfers
    );

    const myNetRow = openNets.find((n) => n.memberId === membership.id);
    const myNetBase = fromCents(myNetRow?.netCents ?? 0);

    // Suggested next payer: active member with lowest open net balance
    const activeIds = new Set(
      trip.members.filter((m) => m.status === 'ACTIVE').map((m) => m.id)
    );
    const sortedCandidates = openNets
      .filter((n) => activeIds.has(n.memberId))
      .sort((a, b) => a.netCents - b.netCents || a.displayName.localeCompare(b.displayName));
    const suggestedPayerName =
      trip.status === 'ACTIVE' && trip.expenses.length > 0 && sortedCandidates[0]
        ? sortedCandidates[0].displayName
        : null;

    const pendingConfirmationsCount = trip.transfers.filter(
      (t) =>
        t.status === 'MARKED_PAID_BY_DEBTOR' &&
        (t.toMemberId === membership.id || membership.role === 'ADMIN')
    ).length;

    const totalSpentCents = trip.expenses.reduce(
      (sum, e) => sum + toCents(toNum(e.baseAmount)),
      0
    );

    return {
      id: trip.id,
      name: trip.name,
      startDate,
      endDate,
      baseCurrency: trip.baseCurrency,
      allowedCurrencies: trip.allowedCurrencies,
      status: trip.status,
      memberCount: trip.members.length,
      myRole: membership.role,
      myNetBase,
      suggestedPayerName,
      pendingConfirmationsCount,
      totalSpentBase: fromCents(totalSpentCents),
      expenseCount: trip.expenses.length,
      homeSortOrder: membership.homeSortOrder,
      phase
    };
  });

  const phaseRank = (p: TripSummaryCard['phase']) =>
    p === 'active' ? 0 : p === 'upcoming' ? 1 : 2;

  return cards.sort((a, b) => {
    const rankDiff = phaseRank(a.phase) - phaseRank(b.phase);
    if (rankDiff !== 0) return rankDiff;

    if (a.phase === 'past') {
      return b.endDate.localeCompare(a.endDate);
    }

    const aOrder = a.homeSortOrder ?? Number.MAX_SAFE_INTEGER;
    const bOrder = b.homeSortOrder ?? Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;

    return a.startDate.localeCompare(b.startDate);
  });
}

export async function getTripDetailForUser(
  tripId: string,
  userId: string
): Promise<TripDetailDTO | null> {
  const myMembership = await prisma.tripMember.findUnique({
    where: {
      tripId_userId: { tripId, userId }
    },
    select: {
      id: true,
      role: true,
      status: true
    }
  });

  if (!myMembership || myMembership.status !== 'ACTIVE') {
    return null;
  }

  const isAdmin = myMembership.role === 'ADMIN';

  const [trip, myPaymentProfilesRaw] = await Promise.all([
    prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        members: {
          orderBy: [{ createdAt: 'asc' }],
          include: {
            user: {
              select: {
                avatarUrl: true,
                avatarType: true,
                avatarValue: true,
                paymentProfiles: {
                  where: { isDefault: true },
                  take: 1,
                  select: { title: true, emoji: true, details: true }
                }
              }
            },
            paymentProfile: {
              select: {
                title: true,
                emoji: true,
                details: true
              }
            }
          }
        },
        categories: {
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
        },
        expenses: {
          where: { deletedAt: null },
          orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
          include: {
            category: {
              select: { name: true, icon: true, color: true }
            },
            createdBy: {
              select: { displayName: true, email: true }
            },
            payers: {
              include: {
                member: { select: { displayName: true } }
              }
            },
            splits: {
              include: {
                member: { select: { displayName: true } }
              }
            }
          }
        },
        settlements: {
          orderBy: { sequenceNumber: 'desc' },
          include: {
            createdBy: { select: { displayName: true, email: true } },
            _count: { select: { expenses: true } },
            transfers: {
              orderBy: { createdAt: 'asc' },
              include: {
                fromMember: {
                  select: { displayName: true, userId: true, status: true }
                },
                toMember: {
                  select: {
                    displayName: true,
                    userId: true,
                    status: true,
                    customPaymentDetails: true,
                    paymentProfile: {
                      select: { title: true, emoji: true, details: true }
                    },
                    user: {
                      select: {
                        paymentProfiles: {
                          where: { isDefault: true },
                          take: 1,
                          select: { title: true, emoji: true, details: true }
                        }
                      }
                    }
                  }
                },
                markedPaidBy: { select: { displayName: true } },
                confirmedBy: { select: { displayName: true } }
              }
            }
          }
        },
        transfers: {
          where: { settlementId: null },
          orderBy: { createdAt: 'desc' },
          include: {
            fromMember: {
              select: { displayName: true, userId: true, status: true }
            },
            toMember: {
              select: {
                displayName: true,
                userId: true,
                status: true,
                customPaymentDetails: true,
                paymentProfile: {
                  select: { title: true, emoji: true, details: true }
                },
                user: {
                  select: {
                    paymentProfiles: {
                      where: { isDefault: true },
                      take: 1,
                      select: { title: true, emoji: true, details: true }
                    }
                  }
                }
              }
            },
            markedPaidBy: { select: { displayName: true } },
            confirmedBy: { select: { displayName: true } }
          }
        },
        invitations: isAdmin
          ? {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                email: true,
                memberId: true,
                status: true,
                expiresAt: true,
                createdAt: true
              }
            }
          : false,
        inviteLinks: isAdmin
          ? {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                token: true,
                maxUses: true,
                usesCount: true,
                isActive: true,
                expiresAt: true,
                createdAt: true
              }
            }
          : false,
        auditLogs: {
          orderBy: { createdAt: 'desc' },
          take: 100
        }
      }
    }),
    prisma.paymentProfile.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
    })
  ]);

  if (!trip) return null;

  const startDate = toDateStr(trip.startDate);
  const endDate = toDateStr(trip.endDate);

  const memberPaymentMap = new Map<
    string,
    { details: string | null; title: string | null; emoji: string | null }
  >();
  const memberNames: Record<string, string> = {};

  const members: SerializedMember[] = trip.members.map((m) => {
    memberNames[m.id] = m.displayName;
    const effective = resolveEffectivePaymentDetails({
      status: m.status,
      customPaymentDetails: m.customPaymentDetails,
      paymentProfile: m.paymentProfile,
      userDefaultPaymentProfile: m.user?.paymentProfiles?.[0] ?? null
    });
    memberPaymentMap.set(m.id, effective);

    const isSelf = m.userId === userId;
    return {
      id: m.id,
      userId: m.userId,
      invitedEmail: canViewInvitedEmail(myMembership.role, userId, m)
        ? m.invitedEmail
        : null,
      displayName: m.displayName,
      avatarUrl: m.user?.avatarUrl ?? null,
      avatarType: m.user?.avatarType ?? null,
      avatarValue: m.user?.avatarValue ?? null,
      role: m.role,
      status: m.status,
      paymentProfileId: isSelf ? m.paymentProfileId : null,
      effectivePaymentDetails: effective.details,
      effectivePaymentTitle: effective.title,
      effectivePaymentEmoji: effective.emoji,
      customPaymentDetails: isSelf ? m.customPaymentDetails : null,
      homeSortOrder: isSelf ? m.homeSortOrder : null,
      joinedAt: m.joinedAt?.toISOString() ?? null
    };
  });

  const categories: SerializedCategory[] = trip.categories.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    color: c.color,
    sortOrder: c.sortOrder,
    isArchived: c.isArchived
  }));

  const expenses: SerializedExpense[] = trip.expenses.map((e) => {
    const occurredIso = e.occurredAt.toISOString();
    return {
      id: e.id,
      tripId: e.tripId,
      clientId: e.clientId,
      settlementId: e.settlementId,
      title: e.title,
      categoryId: e.categoryId,
      categoryName: e.category?.name ?? null,
      categoryIcon: e.category?.icon ?? null,
      categoryColor: e.category?.color ?? null,
      location: e.location,
      notes: e.notes,
      amount: toNum(e.amount),
      currency: e.currency,
      fxRateToBase: toNum(e.fxRateToBase),
      baseAmount: toNum(e.baseAmount),
      fxSource: e.fxSource,
      splitType: e.splitType,
      occurredAt: occurredIso,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
      createdById: e.createdById,
      createdByName: e.createdBy.displayName ?? e.createdBy.email.split('@')[0],
      isPreTrip: occurredIso.slice(0, 10) < startDate,
      payers: e.payers.map((p) => ({
        memberId: p.memberId,
        displayName: p.member.displayName,
        amount: toNum(p.amount),
        baseAmount: toNum(p.baseAmount)
      })),
      splits: e.splits.map((s) => ({
        memberId: s.memberId,
        displayName: s.member.displayName,
        amount: toNum(s.amount),
        baseAmount: toNum(s.baseAmount),
        percentage: s.percentage !== null ? toNum(s.percentage) : null,
        shares: s.shares !== null ? toNum(s.shares) : null
      }))
    };
  });

  const serializeTransfer = (t: {
    id: string;
    tripId: string;
    settlementId: string | null;
    fromMemberId: string;
    toMemberId: string;
    amount: { toNumber: () => number } | number;
    currency: string;
    baseAmount: { toNumber: () => number } | number;
    status: SerializedTransfer['status'];
    notes: string | null;
    markedPaidAt: Date | null;
    confirmedAt: Date | null;
    createdAt: Date;
    fromMember: {
      displayName: string;
      userId: string | null;
      status: SerializedMember['status'];
    };
    toMember: {
      displayName: string;
      userId: string | null;
      status: SerializedMember['status'];
      customPaymentDetails: string | null;
      paymentProfile: { title: string; emoji: string; details: string } | null;
      user?: {
        paymentProfiles: Array<{ title: string; emoji: string; details: string }>;
      } | null;
    };
    markedPaidBy: { displayName: string | null } | null;
    confirmedBy: { displayName: string | null } | null;
  }): SerializedTransfer => {
    const toPayment = resolveEffectivePaymentDetails({
      status: t.toMember.status,
      customPaymentDetails: t.toMember.customPaymentDetails,
      paymentProfile: t.toMember.paymentProfile,
      userDefaultPaymentProfile: t.toMember.user?.paymentProfiles?.[0] ?? null
    });
    return {
      id: t.id,
      tripId: t.tripId,
      settlementId: t.settlementId,
      fromMemberId: t.fromMemberId,
      fromName: t.fromMember.displayName,
      fromUserId: t.fromMember.userId,
      fromStatus: t.fromMember.status,
      toMemberId: t.toMemberId,
      toName: t.toMember.displayName,
      toUserId: t.toMember.userId,
      toStatus: t.toMember.status,
      toPaymentDetails: toPayment.details,
      toPaymentTitle: toPayment.title,
      toPaymentEmoji: toPayment.emoji,
      amount: toNum(t.amount),
      currency: t.currency,
      baseAmount: toNum(t.baseAmount),
      status: t.status,
      notes: t.notes,
      markedPaidAt: t.markedPaidAt?.toISOString() ?? null,
      markedPaidByName: t.markedPaidBy?.displayName ?? null,
      confirmedAt: t.confirmedAt?.toISOString() ?? null,
      confirmedByName: t.confirmedBy?.displayName ?? null,
      createdAt: t.createdAt.toISOString()
    };
  };

  const directTransfers: SerializedTransfer[] = trip.transfers.map(serializeTransfer);

  const settlements: SerializedSettlement[] = trip.settlements.map((s) => {
    const snap = (s.snapshotJson ?? {}) as {
      beforeEdges?: DebtEdge[];
      afterEdges?: DebtEdge[];
    };
    return {
      id: s.id,
      sequenceNumber: s.sequenceNumber,
      label: s.label,
      type: s.type,
      currency: s.currency,
      fxRateFromBase: toNum(s.fxRateFromBase),
      fxSource: s.fxSource,
      status: s.status,
      expenseCount: s._count.expenses,
      beforeEdges: Array.isArray(snap.beforeEdges) ? snap.beforeEdges : [],
      afterEdges: Array.isArray(snap.afterEdges) ? snap.afterEdges : [],
      createdByName: s.createdBy.displayName ?? s.createdBy.email.split('@')[0],
      completedAt: s.completedAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
      transfers: s.transfers.map(serializeTransfer)
    };
  });

  const invitations: SerializedInvitation[] =
    isAdmin && Array.isArray(trip.invitations)
      ? trip.invitations.map((inv) => ({
          id: inv.id,
          email: inv.email,
          memberId: inv.memberId,
          status: inv.status,
          expiresAt: inv.expiresAt.toISOString(),
          createdAt: inv.createdAt.toISOString()
        }))
      : [];

  const inviteLinks: SerializedInviteLink[] =
    isAdmin && Array.isArray(trip.inviteLinks)
      ? trip.inviteLinks.map((lnk) => ({
          id: lnk.id,
          token: lnk.token,
          maxUses: lnk.maxUses,
          usesCount: lnk.usesCount,
          isActive: lnk.isActive,
          expiresAt: lnk.expiresAt?.toISOString() ?? null,
          createdAt: lnk.createdAt.toISOString()
        }))
      : [];

  const auditLogs: SerializedAuditLog[] = trip.auditLogs.map((log) => ({
    id: log.id,
    actorName: log.actorName,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    summary: log.summary,
    diffJson:
      log.diffJson && typeof log.diffJson === 'object' && !Array.isArray(log.diffJson)
        ? (log.diffJson as Record<string, unknown>)
        : null,
    createdAt: log.createdAt.toISOString()
  }));

  const netMemberInputs = members.map((m) => ({
    memberId: m.id,
    displayName: m.displayName
  }));

  const openExpenses = expenses
    .filter((e) => e.settlementId === null)
    .map((e) => ({ payers: e.payers, splits: e.splits }));

  const allExpensesForNet = expenses.map((e) => ({
    payers: e.payers,
    splits: e.splits
  }));

  const allTransfersForNet = [
    ...directTransfers,
    ...settlements.flatMap((s) => s.transfers)
  ];

  const openNetCents = computeMemberNets(
    netMemberInputs,
    openExpenses,
    directTransfers
  );
  const totalNetCents = computeMemberNets(
    netMemberInputs,
    allExpensesForNet,
    allTransfersForNet
  );

  const memberById = new Map(members.map((m) => [m.id, m]));

  const toNetRow = (n: (typeof openNetCents)[number]): MemberNetRow => {
    const m = memberById.get(n.memberId);
    const pay = memberPaymentMap.get(n.memberId) ?? {
      details: null,
      title: null,
      emoji: null
    };
    return {
      memberId: n.memberId,
      displayName: n.displayName,
      status: m?.status ?? 'ACTIVE',
      avatarUrl: m?.avatarUrl ?? null,
      avatarType: m?.avatarType ?? null,
      avatarValue: m?.avatarValue ?? null,
      paidBase: fromCents(n.paidCents),
      consumedBase: fromCents(n.consumedCents),
      transfersOutBase: fromCents(n.transfersOutCents),
      transfersInBase: fromCents(n.transfersInCents),
      netBase: fromCents(n.netCents),
      effectivePaymentDetails: pay.details,
      effectivePaymentTitle: pay.title,
      effectivePaymentEmoji: pay.emoji
    };
  };

  const openNets = openNetCents.map(toNetRow);
  const totalNets = totalNetCents.map(toNetRow);

  const openBeforeEdges = computeBilateralEdges(openExpenses, memberNames);
  const openAfterEdges = simplifyDebts(openNetCents);

  const totalSpentCents = expenses.reduce((sum, e) => sum + toCents(e.baseAmount), 0);
  const unconsolidatedExpenseCount = openExpenses.length;
  const unconfirmedTransfersCount = allTransfersForNet.filter(
    (t) => t.status !== 'CONFIRMED'
  ).length;
  const allNetsZero = totalNetCents.every((n) => Math.abs(n.netCents) === 0);

  const canCloseTrip =
    isAdmin &&
    trip.status === 'ACTIVE' &&
    unconsolidatedExpenseCount === 0 &&
    unconfirmedTransfersCount === 0 &&
    allNetsZero;

  const myPaymentProfiles: SerializedPaymentProfile[] = myPaymentProfilesRaw.map((p) => ({
    id: p.id,
    title: p.title,
    emoji: p.emoji,
    details: p.details,
    isDefault: p.isDefault,
    sortOrder: p.sortOrder
  }));

  return {
    id: trip.id,
    name: trip.name,
    startDate,
    endDate,
    baseCurrency: trip.baseCurrency,
    allowedCurrencies: trip.allowedCurrencies,
    arsRateSource: trip.arsRateSource,
    fixedFxRates: normalizeFixedFx(trip.fixedFxRates),
    requireReceiverConfirm: trip.requireReceiverConfirm,
    budgetPerPerson: trip.budgetPerPerson !== null ? toNum(trip.budgetPerPerson) : null,
    status: trip.status,
    closedAt: trip.closedAt?.toISOString() ?? null,
    createdAt: trip.createdAt.toISOString(),
    myUserId: userId,
    myMemberId: myMembership.id,
    myRole: myMembership.role,
    members,
    categories,
    expenses,
    settlements,
    directTransfers,
    invitations,
    inviteLinks,
    auditLogs,
    openNets,
    totalNets,
    openBeforeEdges,
    openAfterEdges,
    totalSpentBase: fromCents(totalSpentCents),
    unconsolidatedExpenseCount,
    unconfirmedTransfersCount,
    canCloseTrip,
    myPaymentProfiles
  };
}

export interface MinimalInvitePreview {
  valid: boolean;
  reason?: 'not_found' | 'expired' | 'revoked' | 'accepted' | 'declined' | 'trip_closed' | 'full';
  tripName: string;
  startDate: string;
  endDate: string;
  inviterName: string;
  activeMemberCount: number;
}

/**
 * Public minimal preview for /invitar/[token].
 * STRICTLY returns only tripName, startDate, endDate, inviterName, activeMemberCount
 * (+ valid/reason state). Zero PII, zero expenses, zero balances.
 */
export async function getInvitePreview(token: string): Promise<MinimalInvitePreview | null> {
  if (!token || token.length < 8) return null;
  const tokenHash = hashInviteToken(token);

  const invite = await prisma.tripInvitation.findUnique({
    where: { tokenHash },
    select: {
      status: true,
      expiresAt: true,
      invitedBy: { select: { displayName: true } },
      trip: {
        select: {
          name: true,
          startDate: true,
          endDate: true,
          status: true,
          members: {
            where: { status: 'ACTIVE' },
            select: { id: true }
          }
        }
      }
    }
  });

  if (!invite) return null;

  let valid = true;
  let reason: MinimalInvitePreview['reason'];
  if (invite.status === 'REVOKED') {
    valid = false;
    reason = 'revoked';
  } else if (invite.status === 'ACCEPTED') {
    valid = false;
    reason = 'accepted';
  } else if (invite.status === 'DECLINED') {
    valid = false;
    reason = 'declined';
  } else if (invite.status === 'EXPIRED' || invite.expiresAt.getTime() < Date.now()) {
    valid = false;
    reason = 'expired';
  } else if (invite.trip.status === 'CLOSED') {
    valid = false;
    reason = 'trip_closed';
  }

  return {
    valid,
    reason,
    tripName: invite.trip.name,
    startDate: toDateStr(invite.trip.startDate),
    endDate: toDateStr(invite.trip.endDate),
    inviterName: invite.invitedBy.displayName ?? 'Organizador',
    activeMemberCount: invite.trip.members.length
  };
}

/**
 * Public minimal preview for /unirse/[token].
 * STRICTLY returns only tripName, startDate, endDate, inviterName, activeMemberCount
 * (+ valid/reason state). Zero PII, zero expenses, zero balances.
 */
export async function getJoinLinkPreview(token: string): Promise<MinimalInvitePreview | null> {
  if (!token || token.length < 8) return null;

  const link = await prisma.tripInviteLink.findUnique({
    where: { token },
    select: {
      isActive: true,
      expiresAt: true,
      maxUses: true,
      usesCount: true,
      createdBy: { select: { displayName: true } },
      trip: {
        select: {
          name: true,
          startDate: true,
          endDate: true,
          status: true,
          members: {
            select: { status: true }
          }
        }
      }
    }
  });

  if (!link) return null;

  const activeMemberCount = link.trip.members.filter((m) => m.status === 'ACTIVE').length;
  const totalMemberCount = link.trip.members.length;

  let valid = true;
  let reason: MinimalInvitePreview['reason'];
  if (!link.isActive) {
    valid = false;
    reason = 'revoked';
  } else if (link.expiresAt && link.expiresAt.getTime() < Date.now()) {
    valid = false;
    reason = 'expired';
  } else if (link.maxUses !== null && link.usesCount >= link.maxUses) {
    valid = false;
    reason = 'full';
  } else if (link.trip.status === 'CLOSED') {
    valid = false;
    reason = 'trip_closed';
  } else if (totalMemberCount >= MAX_TRIP_MEMBERS) {
    valid = false;
    reason = 'full';
  }

  return {
    valid,
    reason,
    tripName: link.trip.name,
    startDate: toDateStr(link.trip.startDate),
    endDate: toDateStr(link.trip.endDate),
    inviterName: link.createdBy.displayName ?? 'Organizador',
    activeMemberCount
  };
}

import type { Prisma, PrismaClient } from '@prisma/client';

type DbLike = PrismaClient | Prisma.TransactionClient;

export async function recordAuditLog(
  txOrDb: DbLike,
  params: {
    tripId: string;
    actorUserId: string;
    actorName: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    diffJson?: Record<string, unknown> | null;
  }
): Promise<void> {
  await txOrDb.tripAuditLog.create({
    data: {
      tripId: params.tripId,
      actorUserId: params.actorUserId,
      actorName: params.actorName.slice(0, 120),
      action: params.action.slice(0, 64),
      entityType: params.entityType.slice(0, 32),
      entityId: params.entityId ? params.entityId.slice(0, 64) : null,
      summary: params.summary.slice(0, 280),
      diffJson:
        params.diffJson !== undefined && params.diffJson !== null
          ? (params.diffJson as Prisma.InputJsonValue)
          : undefined
    }
  });
}

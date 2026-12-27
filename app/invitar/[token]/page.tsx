import { notFound } from 'next/navigation';
import { ensureDbUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getInvitePreview } from '@/lib/trip-queries';
import type { SerializedPaymentProfile } from '@/lib/types';
import { InviteAcceptClient } from './_components/invite-accept-client';

export const dynamic = 'force-dynamic';

export default async function InvitePage({
  params
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = await getInvitePreview(token);
  if (!preview) {
    notFound();
  }

  const ensured = await ensureDbUser();
  let profiles: SerializedPaymentProfile[] = [];
  if (ensured) {
    const rows = await prisma.paymentProfile.findMany({
      where: { userId: ensured.user.id },
      orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
    });
    profiles = rows.map((r) => ({
      id: r.id,
      title: r.title,
      emoji: r.emoji,
      details: r.details,
      isDefault: r.isDefault,
      sortOrder: r.sortOrder
    }));
  }

  return (
    <InviteAcceptClient
      token={token}
      preview={preview}
      userEmail={ensured?.user.email ?? null}
      paymentProfiles={profiles}
    />
  );
}

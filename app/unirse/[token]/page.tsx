import { notFound } from 'next/navigation';
import { ensureDbUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getJoinLinkPreview } from '@/lib/trip-queries';
import type { SerializedPaymentProfile } from '@/lib/types';
import { JoinLinkClient } from './_components/join-link-client';

export const dynamic = 'force-dynamic';

export default async function JoinLinkPage({
  params
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = await getJoinLinkPreview(token);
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
    <JoinLinkClient
      token={token}
      preview={preview}
      isAuthenticated={Boolean(ensured)}
      paymentProfiles={profiles}
    />
  );
}

import { redirect } from 'next/navigation';
import { ensureDbUser, getAccountCenterUrl } from '@/lib/auth';
import { prisma } from '@/lib/db';
import type { SerializedPaymentProfile } from '@/lib/types';
import { PaymentProfilesClient } from './_components/payment-profiles-client';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const ensured = await ensureDbUser();
  if (!ensured) {
    redirect('/auth/login?next=/app/settings');
  }

  const rows = await prisma.paymentProfile.findMany({
    where: { userId: ensured.user.id },
    orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
  });

  const profiles: SerializedPaymentProfile[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    emoji: r.emoji,
    details: r.details,
    isDefault: r.isDefault,
    sortOrder: r.sortOrder
  }));

  return (
    <PaymentProfilesClient
      initialProfiles={profiles}
      accountCenterUrl={getAccountCenterUrl()}
    />
  );
}

import { redirect } from 'next/navigation';
import { ensureDbUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getHomeTripsForUser } from '@/lib/trip-queries';
import { TripsHomeClient } from './_components/trips-home-client';

export const dynamic = 'force-dynamic';

export default async function AppHomePage() {
  const ensured = await ensureDbUser();
  if (!ensured) {
    redirect('/auth/login?next=/app');
  }

  const [trips, profileCount] = await Promise.all([
    getHomeTripsForUser(ensured.user.id),
    prisma.paymentProfile.count({ where: { userId: ensured.user.id } })
  ]);

  return (
    <TripsHomeClient
      initialTrips={trips}
      hasPaymentProfile={profileCount > 0}
    />
  );
}

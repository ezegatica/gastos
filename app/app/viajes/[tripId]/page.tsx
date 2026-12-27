import { notFound, redirect } from 'next/navigation';
import { ensureDbUser } from '@/lib/auth';
import { getTripDetailForUser } from '@/lib/trip-queries';
import { TripWorkspace } from './_components/trip-workspace';

export const dynamic = 'force-dynamic';

export default async function TripDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const [{ tripId }, sp] = await Promise.all([params, searchParams]);
  const ensured = await ensureDbUser();
  if (!ensured) {
    const suffix = sp.nuevo === '1' ? '?nuevo=1' : '';
    redirect(
      `/auth/login?next=${encodeURIComponent(`/app/viajes/${tripId}${suffix}`)}`
    );
  }

  const trip = await getTripDetailForUser(tripId, ensured.user.id);
  if (!trip) {
    notFound();
  }

  return (
    <TripWorkspace
      initialTrip={trip}
      autoOpenNewExpense={sp.nuevo === '1' && trip.status === 'ACTIVE'}
    />
  );
}

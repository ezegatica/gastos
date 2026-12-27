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
  searchParams: Promise<{ nuevo?: string; invitar?: string }>;
}) {
  const [{ tripId }, sp] = await Promise.all([params, searchParams]);
  const ensured = await ensureDbUser();
  if (!ensured) {
    const query = new URLSearchParams();
    if (sp.nuevo === '1') query.set('nuevo', '1');
    if (sp.invitar === '1') query.set('invitar', '1');
    const suffix = query.toString() ? `?${query.toString()}` : '';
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
      autoOpenInvite={
        sp.invitar === '1' &&
        trip.status === 'ACTIVE' &&
        trip.myRole === 'ADMIN'
      }
    />
  );
}

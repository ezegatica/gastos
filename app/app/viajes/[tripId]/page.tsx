import { notFound, redirect } from 'next/navigation';
import { ensureDbUser } from '@/lib/auth';
import { getTripDetailForUser } from '@/lib/trip-queries';
import { TripWorkspace } from './_components/trip-workspace';

export const dynamic = 'force-dynamic';

export default async function TripDetailPage({
  params
}: {
  params: Promise<{ tripId: string }>;
}) {
  const ensured = await ensureDbUser();
  if (!ensured) {
    const { tripId } = await params;
    redirect(`/auth/login?next=${encodeURIComponent(`/app/viajes/${tripId}`)}`);
  }

  const { tripId } = await params;
  const trip = await getTripDetailForUser(tripId, ensured.user.id);
  if (!trip) {
    notFound();
  }

  return <TripWorkspace initialTrip={trip} />;
}

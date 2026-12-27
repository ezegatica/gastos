'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Plus,
  Users
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { reorderTripsAction } from '@/app/app/actions';
import { CreatePaymentProfileDialog } from '@/components/create-payment-profile-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import type { TripSummaryCard } from '@/lib/types';
import { cn, formatDateShort, formatMoney } from '@/lib/utils';
import { CreateTripDialog } from './create-trip-dialog';

function TripCardRow({
  trip,
  sortable = false,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown
}: {
  trip: TripSummaryCard;
  sortable?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: trip.id, disabled: !sortable });

  const style = sortable
    ? {
        transform: CSS.Transform.toString(transform),
        transition
      }
    : undefined;

  const netPositive = trip.myNetBase > 0.004;
  const netNegative = trip.myNetBase < -0.004;

  const statusBadge =
    trip.status === 'CLOSED' ? (
      <Badge variant="secondary">Finalizado</Badge>
    ) : trip.phase === 'active' ? (
      <Badge variant="positive">En curso</Badge>
    ) : (
      <Badge variant="outline">Próximo</Badge>
    );

  return (
    <Card
      ref={setNodeRef}
      style={style}
      className={cn(
        'group relative transition-colors hover:border-primary/40',
        isDragging && 'z-20 opacity-85 shadow-md'
      )}
    >
      <div className="flex items-stretch">
        {sortable && (
          <div className="flex flex-col items-center justify-center gap-0.5 border-r border-border px-1.5 text-muted-foreground">
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="touch-none rounded p-1 hover:bg-secondary hover:text-foreground"
              aria-label={`Reordenar ${trip.name}`}
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <div className="flex flex-col">
              <button
                type="button"
                onClick={onMoveUp}
                disabled={!canMoveUp}
                className="rounded p-0.5 hover:bg-secondary disabled:opacity-25"
                aria-label={`Subir ${trip.name}`}
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={onMoveDown}
                disabled={!canMoveDown}
                className="rounded p-0.5 hover:bg-secondary disabled:opacity-25"
                aria-label={`Bajar ${trip.name}`}
              >
                <ArrowDown className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <Link
            href={`/app/viajes/${trip.id}`}
            className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold leading-tight">
                  {trip.name}
                </h3>
                {statusBadge}
                {trip.pendingConfirmationsCount > 0 && (
                  <Badge variant="warning" className="tabular-nums">
                    {trip.pendingConfirmationsCount} por confirmar
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {formatDateShort(trip.startDate)} – {formatDateShort(trip.endDate)}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="h-3.5 w-3.5" />
                  {trip.memberCount}
                </span>
                {trip.status === 'ACTIVE' && trip.suggestedPayerName && (
                  <span>Le toca: {trip.suggestedPayerName}</span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-border pt-2.5 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
              <span className="text-xs text-muted-foreground sm:hidden">
                Tu saldo
              </span>
              <p
                className={cn(
                  'text-base font-semibold tabular-nums',
                  netPositive && 'text-positive',
                  netNegative && 'text-negative',
                  !netPositive && !netNegative && 'text-muted-foreground'
                )}
              >
                {formatMoney(trip.myNetBase, trip.baseCurrency, { signed: true })}
              </p>
              <p className="hidden text-xs text-muted-foreground tabular-nums sm:block">
                Total {formatMoney(trip.totalSpentBase, trip.baseCurrency)}
              </p>
            </div>
          </Link>

          {trip.status === 'ACTIVE' && (
            <div className="flex items-center justify-end border-t border-border px-4 py-2">
              <Button
                asChild
                size="sm"
                variant={trip.phase !== 'upcoming' ? 'secondary' : 'ghost'}
              >
                <Link href={`/app/viajes/${trip.id}?nuevo=1`}>
                  <Plus className="h-3.5 w-3.5" />
                  {trip.phase !== 'upcoming'
                    ? 'Cargar gasto'
                    : 'Gasto pre-viaje'}
                </Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export function TripsHomeClient({
  initialTrips,
  hasPaymentProfile = true
}: {
  initialTrips: TripSummaryCard[];
  hasPaymentProfile?: boolean;
}) {
  const [trips, setTrips] = useState<TripSummaryCard[]>(initialTrips);
  const [createOpen, setCreateOpen] = useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [hasProfile, setHasProfile] = useState(hasPaymentProfile);
  const [closedOpen, setClosedOpen] = useState(false);
  const [, startTransition] = useTransition();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const activeTrips = useMemo(
    () => trips.filter((t) => t.status === 'ACTIVE' && t.phase !== 'upcoming'),
    [trips]
  );

  const upcomingTrips = useMemo(
    () => trips.filter((t) => t.status === 'ACTIVE' && t.phase === 'upcoming'),
    [trips]
  );

  const closedTrips = useMemo(
    () => trips.filter((t) => t.status === 'CLOSED'),
    [trips]
  );

  const persistOrder = (nextSection: TripSummaryCard[], isUpcoming: boolean) => {
    const nextUpcoming = isUpcoming ? nextSection : upcomingTrips;
    const nextActive = isUpcoming ? activeTrips : nextSection;
    const reordered = [...nextActive, ...nextUpcoming, ...closedTrips];
    setTrips(reordered);

    startTransition(async () => {
      const orderedIds = [...nextActive, ...nextUpcoming].map((t) => t.id);
      const res = await reorderTripsAction(orderedIds);
      if (!res.ok) {
        toast.error(res.error);
        setTrips(trips);
      }
    });
  };

  const handleUpcomingDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = upcomingTrips.findIndex((t) => t.id === active.id);
    const newIndex = upcomingTrips.findIndex((t) => t.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    persistOrder(arrayMove(upcomingTrips, oldIndex, newIndex), true);
  };

  const moveUpcoming = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= upcomingTrips.length) return;
    persistOrder(arrayMove(upcomingTrips, index, target), true);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Viajes</h1>
        <Button
          variant={activeTrips.length > 0 ? 'outline' : 'default'}
          onClick={() => setCreateOpen(true)}
        >
          <Plus className="h-4 w-4" />
          Nuevo viaje
        </Button>
      </div>

      {!hasProfile && (
        <Card className="flex flex-col gap-3 border-primary/30 bg-accent/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Falta tu perfil de cobro</p>
            <p className="text-xs text-muted-foreground">
              Cargá tu alias, CBU o datos para que el resto sepa cómo transferirte.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={() => setPaymentDialogOpen(true)}
          >
            Crear perfil
          </Button>
        </Card>
      )}

      {activeTrips.length === 1 && (
        <Button asChild size="lg" className="w-full sm:w-auto">
          <Link href={`/app/viajes/${activeTrips[0].id}?nuevo=1`}>
            <Plus className="h-4 w-4" />
            <span className="truncate">
              Cargar gasto en {activeTrips[0].name}
            </span>
          </Link>
        </Button>
      )}

      {activeTrips.length > 1 && (
        <Popover>
          <PopoverTrigger asChild>
            <Button size="lg" className="w-full sm:w-auto">
              <Plus className="h-4 w-4" />
              Cargar gasto
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-1.5">
            <div className="space-y-0.5">
              {activeTrips.map((trip) => (
                <Link
                  key={trip.id}
                  href={`/app/viajes/${trip.id}?nuevo=1`}
                  className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-secondary"
                >
                  <span className="truncate font-medium">{trip.name}</span>
                  <span
                    className={cn(
                      'shrink-0 text-xs font-medium tabular-nums',
                      trip.myNetBase > 0.004 && 'text-positive',
                      trip.myNetBase < -0.004 && 'text-negative',
                      Math.abs(trip.myNetBase) <= 0.004 &&
                        'text-muted-foreground'
                    )}
                  >
                    {formatMoney(trip.myNetBase, trip.baseCurrency, {
                      signed: true
                    })}
                  </span>
                </Link>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      )}

      {trips.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium">Todavía no tenés viajes</p>
          <Button className="mt-4" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Crear viaje
          </Button>
        </Card>
      ) : (
        <>
          {activeTrips.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-foreground">En curso</h2>
              <div className="space-y-2.5">
                {activeTrips.map((trip) => (
                  <TripCardRow key={trip.id} trip={trip} />
                ))}
              </div>
            </section>
          )}

          {upcomingTrips.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-foreground">Próximos</h2>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleUpcomingDragEnd}
              >
                <SortableContext
                  items={upcomingTrips.map((t) => t.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2.5">
                    {upcomingTrips.map((trip, idx) => (
                      <TripCardRow
                        key={trip.id}
                        trip={trip}
                        sortable
                        canMoveUp={idx > 0}
                        canMoveDown={idx < upcomingTrips.length - 1}
                        onMoveUp={() => moveUpcoming(idx, -1)}
                        onMoveDown={() => moveUpcoming(idx, 1)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            </section>
          )}

          {closedTrips.length > 0 && (
            <section className="space-y-3">
              <button
                type="button"
                onClick={() => setClosedOpen((v) => !v)}
                className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                {closedOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <span>Finalizados</span>
                <span className="tabular-nums text-xs">({closedTrips.length})</span>
              </button>
              {closedOpen && (
                <div className="space-y-2.5">
                  {closedTrips.map((trip) => (
                    <TripCardRow key={trip.id} trip={trip} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <CreateTripDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        existingTrips={trips}
      />

      <CreatePaymentProfileDialog
        open={paymentDialogOpen}
        onOpenChange={setPaymentDialogOpen}
        onCreated={() => setHasProfile(true)}
      />
    </div>
  );
}

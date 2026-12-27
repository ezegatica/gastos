'use client';

import { ArrowLeft, Plus, UserPlus, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CreatePaymentProfileDialog } from '@/components/create-payment-profile-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  QUEUE_UPDATED_EVENT,
  getTripSnapshot,
  listPendingExpenses,
  saveTripSnapshot
} from '@/lib/offline-queue';
import type {
  OfflineExpensePayload,
  SerializedExpense,
  TripDetailDTO
} from '@/lib/types';
import { formatDateShort } from '@/lib/utils';
import { ActivityTab } from './activity-tab';
import { ExpenseDrawer } from './expense-drawer';
import { ExpensesTab } from './expenses-tab';
import { InvitePeopleDialog } from './invite-people-dialog';
import { MemberNetsStrip } from './member-nets-strip';
import { SettingsTab } from './settings-tab';
import { SettlementsTab } from './settlements-tab';
import { SummaryTab } from './summary-tab';

export function TripWorkspace({
  initialTrip,
  autoOpenNewExpense = false,
  autoOpenInvite = false
}: {
  initialTrip: TripDetailDTO;
  autoOpenNewExpense?: boolean;
  autoOpenInvite?: boolean;
}) {
  const [trip, setTrip] = useState<TripDetailDTO>(initialTrip);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingExpenses, setPendingExpenses] = useState<OfflineExpensePayload[]>([]);
  const [activeTab, setActiveTab] = useState('gastos');

  const [drawerOpen, setDrawerOpen] = useState(autoOpenNewExpense);
  const [inviteOpen, setInviteOpen] = useState(autoOpenInvite);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [profileCreated, setProfileCreated] = useState(false);
  const [editingExpense, setEditingExpense] = useState<SerializedExpense | null>(null);

  // Sync latest server data into state + offline snapshot
  useEffect(() => {
    saveTripSnapshot(initialTrip.id, initialTrip);
    const timer = window.setTimeout(() => setTrip(initialTrip), 0);
    return () => window.clearTimeout(timer);
  }, [initialTrip]);

  const refreshPending = useCallback(async () => {
    const items = await listPendingExpenses(trip.id);
    setPendingExpenses(items);
  }, [trip.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsOffline(!navigator.onLine);
      void refreshPending();
    }, 0);

    if (!navigator.onLine) {
      getTripSnapshot(trip.id).then((snap) => {
        if (snap?.data) setTrip(snap.data);
      });
    }

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onQueue = () => {
      void refreshPending();
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(QUEUE_UPDATED_EVENT, onQueue);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(QUEUE_UPDATED_EVENT, onQueue);
    };
  }, [trip.id, refreshPending]);

  const openNewExpense = () => {
    setEditingExpense(null);
    setDrawerOpen(true);
  };

  const openEditExpense = (expense: SerializedExpense) => {
    setEditingExpense(expense);
    setDrawerOpen(true);
  };

  const handleDrawerOpenChange = (open: boolean) => {
    setDrawerOpen(open);
    if (!open && typeof window !== 'undefined' && window.location.search.includes('nuevo=')) {
      const next = new URLSearchParams(window.location.search);
      next.delete('nuevo');
      const qs = next.toString();
      window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    }
  };

  const handleInviteOpenChange = (open: boolean) => {
    setInviteOpen(open);
    if (!open && typeof window !== 'undefined' && window.location.search.includes('invitar=')) {
      const next = new URLSearchParams(window.location.search);
      next.delete('invitar');
      const qs = next.toString();
      window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <Link
            href="/app"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Viajes
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              {trip.name}
            </h1>
            {trip.status === 'CLOSED' && (
              <Badge variant="secondary">Cerrado</Badge>
            )}
            {isOffline && (
              <Badge variant="outline" className="gap-1">
                <WifiOff className="h-3 w-3" />
                Offline
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatDateShort(trip.startDate)} – {formatDateShort(trip.endDate)} ·{' '}
            {trip.baseCurrency}
          </p>
        </div>

        {trip.status === 'ACTIVE' && (
          <div className="flex shrink-0 items-center gap-2">
            {trip.myRole === 'ADMIN' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setInviteOpen(true)}
                className="sm:h-9 sm:px-3 sm:text-sm"
              >
                <UserPlus className="h-4 w-4" />
                Invitar
              </Button>
            )}
            <Button onClick={openNewExpense} className="hidden sm:inline-flex">
              <Plus className="h-4 w-4" />
              Nuevo gasto
            </Button>
          </div>
        )}
      </div>

      {/* Payment profile prompt */}
      {trip.status === 'ACTIVE' &&
        trip.myPaymentProfiles.length === 0 &&
        !profileCreated && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-accent/40 px-4 py-2.5 text-xs">
            <span>No cargaste tus datos de cobro para este viaje.</span>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              onClick={() => setPaymentDialogOpen(true)}
            >
              Cargar datos
            </Button>
          </div>
        )}

      {/* Member nets horizontal strip */}
      <MemberNetsStrip
        nets={trip.openNets}
        baseCurrency={trip.baseCurrency}
        tripStatus={trip.status}
      />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <TabsList className="w-max min-w-full justify-start sm:w-auto">
            <TabsTrigger value="gastos">Gastos</TabsTrigger>
            <TabsTrigger value="consolidar" className="gap-1.5">
              Consolidar
              {trip.unconfirmedTransfersCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums">
                  {trip.unconfirmedTransfersCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="resumen">Resumen</TabsTrigger>
            <TabsTrigger value="actividad">Actividad</TabsTrigger>
            <TabsTrigger value="config">Config</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="gastos">
          <ExpensesTab
            trip={trip}
            pendingExpenses={pendingExpenses}
            onEdit={openEditExpense}
            onRefreshPending={refreshPending}
          />
        </TabsContent>

        <TabsContent value="consolidar">
          <SettlementsTab trip={trip} />
        </TabsContent>

        <TabsContent value="resumen">
          <SummaryTab trip={trip} />
        </TabsContent>

        <TabsContent value="actividad">
          <ActivityTab logs={trip.auditLogs} />
        </TabsContent>

        <TabsContent value="config">
          <SettingsTab trip={trip} />
        </TabsContent>
      </Tabs>

      {/* Mobile FAB */}
      {trip.status === 'ACTIVE' && (
        <button
          type="button"
          onClick={openNewExpense}
          aria-label="Nuevo gasto"
          className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95 sm:hidden"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      <ExpenseDrawer
        open={drawerOpen}
        onOpenChange={handleDrawerOpenChange}
        trip={trip}
        editingExpense={editingExpense}
        onQueuedOffline={refreshPending}
      />

      {trip.myRole === 'ADMIN' && (
        <InvitePeopleDialog
          open={inviteOpen}
          onOpenChange={handleInviteOpenChange}
          trip={trip}
        />
      )}

      <CreatePaymentProfileDialog
        open={paymentDialogOpen}
        onOpenChange={setPaymentDialogOpen}
        onCreated={() => setProfileCreated(true)}
      />
    </div>
  );
}

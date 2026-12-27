'use client';

import { RefreshCw, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  QUEUE_UPDATED_EVENT,
  listPendingExpenses,
  syncOfflineQueue
} from '@/lib/offline-queue';

export function OfflineSyncBanner() {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshQueue = useCallback(async () => {
    const items = await listPendingExpenses();
    setPendingCount(items.length);
    setErrorCount(items.filter((i) => Boolean(i.syncError)).length);
  }, []);

  const handleSync = useCallback(
    async (silent = false) => {
      if (!navigator.onLine) return;
      setSyncing(true);
      try {
        const res = await syncOfflineQueue();
        await refreshQueue();
        if (res.synced > 0) {
          toast.success(
            res.synced === 1
              ? '1 gasto sincronizado'
              : `${res.synced} gastos sincronizados`
          );
          router.refresh();
        } else if (res.failed > 0 && !silent) {
          toast.error('No se pudieron sincronizar algunos gastos');
        }
      } finally {
        setSyncing(false);
      }
    },
    [refreshQueue, router]
  );

  useEffect(() => {
    let active = true;
    const syncInitial = () => {
      if (!active) return;
      setOnline(navigator.onLine);
      void refreshQueue();
    };
    const timer = window.setTimeout(syncInitial, 0);

    const onOnline = () => {
      setOnline(true);
      void handleSync(true);
    };
    const onOffline = () => setOnline(false);
    const onQueue = () => {
      void refreshQueue();
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(QUEUE_UPDATED_EVENT, onQueue);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(QUEUE_UPDATED_EVENT, onQueue);
    };
  }, [handleSync, refreshQueue]);

  if (online && pendingCount === 0) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-border bg-secondary px-4 py-2 text-xs text-foreground"
    >
      <div className="flex min-w-0 items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">
          {!online
            ? pendingCount > 0
              ? `Sin conexión · ${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'}`
              : 'Sin conexión'
            : errorCount > 0
              ? `${pendingCount} por sincronizar (${errorCount} con error)`
              : `${pendingCount} ${pendingCount === 1 ? 'gasto pendiente' : 'gastos pendientes'}`}
        </span>
      </div>
      {online && pendingCount > 0 && (
        <Button
          size="sm"
          variant="outline"
          className="h-7 shrink-0 px-2.5 text-xs"
          onClick={() => handleSync(false)}
          disabled={syncing}
        >
          <RefreshCw
            className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`}
          />
          Sincronizar
        </Button>
      )}
    </div>
  );
}

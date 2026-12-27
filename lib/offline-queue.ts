'use client';

import type { OfflineExpensePayload, TripDetailDTO } from '@/lib/types';

const DB_NAME = 'gastos-offline';
const DB_VERSION = 1;
const STORE_PENDING = 'pending_expenses';
const STORE_SNAPSHOTS = 'trip_snapshots';

export const QUEUE_UPDATED_EVENT = 'gastos-queue-updated';

interface TripSnapshotRecord {
  tripId: string;
  savedAt: string;
  data: TripDetailDTO;
}

function emitQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUEUE_UPDATED_EVENT));
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IDB'));
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PENDING)) {
        db.createObjectStore(STORE_PENDING, { keyPath: 'clientId' });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'tripId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IDB request failed'));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IDB tx failed'));
        };
      })
  );
}

export async function enqueueOfflineExpense(
  payload: OfflineExpensePayload
): Promise<void> {
  await runTx(STORE_PENDING, 'readwrite', (store) => store.put(payload));
  emitQueueUpdated();
}

export async function listPendingExpenses(
  tripId?: string
): Promise<OfflineExpensePayload[]> {
  try {
    const all = await runTx<OfflineExpensePayload[]>(
      STORE_PENDING,
      'readonly',
      (store) => store.getAll()
    );
    const filtered = tripId ? all.filter((item) => item.tripId === tripId) : all;
    return filtered.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  } catch {
    return [];
  }
}

export async function removePendingExpense(clientId: string): Promise<void> {
  try {
    await runTx(STORE_PENDING, 'readwrite', (store) => store.delete(clientId));
    emitQueueUpdated();
  } catch {
    // ignore storage errors
  }
}

export async function updatePendingExpenseError(
  clientId: string,
  error: string
): Promise<void> {
  try {
    const existing = await runTx<OfflineExpensePayload | undefined>(
      STORE_PENDING,
      'readonly',
      (store) => store.get(clientId)
    );
    if (!existing) return;
    await runTx(STORE_PENDING, 'readwrite', (store) =>
      store.put({ ...existing, syncError: error })
    );
    emitQueueUpdated();
  } catch {
    // ignore storage errors
  }
}

export async function saveTripSnapshot(
  tripId: string,
  data: TripDetailDTO
): Promise<void> {
  try {
    const record: TripSnapshotRecord = {
      tripId,
      savedAt: new Date().toISOString(),
      data
    };
    await runTx(STORE_SNAPSHOTS, 'readwrite', (store) => store.put(record));
  } catch {
    // ignore storage errors
  }
}

export async function getTripSnapshot(
  tripId: string
): Promise<TripSnapshotRecord | null> {
  try {
    const record = await runTx<TripSnapshotRecord | undefined>(
      STORE_SNAPSHOTS,
      'readonly',
      (store) => store.get(tripId)
    );
    return record ?? null;
  } catch {
    return null;
  }
}

let activeSync: Promise<{ synced: number; failed: number }> | null = null;

export async function syncOfflineQueue(): Promise<{
  synced: number;
  failed: number;
}> {
  if (typeof window === 'undefined' || !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  if (activeSync) return activeSync;

  activeSync = (async () => {
    const pending = await listPendingExpenses();
    let synced = 0;
    let failed = 0;

    for (const item of pending) {
      try {
        const res = await fetch(`/api/trips/${item.tripId}/expenses`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: item.clientId,
            title: item.title,
            categoryId: item.categoryId,
            location: item.location,
            notes: item.notes,
            amount: item.amount,
            currency: item.currency,
            fxRateToBase: item.fxRateToBase,
            fxSource: item.fxSource,
            splitType: item.splitType,
            occurredAt: item.occurredAt,
            payers: item.payers,
            splits: item.splits
          })
        });

        if (res.ok || res.status === 409) {
          await removePendingExpense(item.clientId);
          synced += 1;
        } else {
          let message = `Error ${res.status}`;
          try {
            const data = (await res.json()) as { error?: string };
            if (data?.error) message = data.error;
          } catch {
            // keep default message
          }
          await updatePendingExpenseError(item.clientId, message);
          failed += 1;
        }
      } catch {
        failed += 1;
        break;
      }
    }

    return { synced, failed };
  })().finally(() => {
    activeSync = null;
  });

  return activeSync;
}

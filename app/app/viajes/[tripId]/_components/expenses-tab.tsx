'use client';

import {
  Clock,
  Copy,
  Filter,
  Lock,
  Pencil,
  Search,
  Trash2,
  Users
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  deleteExpenseAction,
  duplicateExpenseAction
} from '@/app/app/viajes/[tripId]/actions';
import { CategoryIcon } from '@/components/category-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import { removePendingExpense } from '@/lib/offline-queue';
import type {
  OfflineExpensePayload,
  SerializedExpense,
  TripDetailDTO
} from '@/lib/types';
import { formatDateTimeAR, formatMoney } from '@/lib/utils';

function getExpenseLabel(exp: SerializedExpense): string {
  if (exp.title && exp.title.trim()) return exp.title.trim();
  if (exp.categoryName && exp.categoryName.trim()) return exp.categoryName.trim();
  if (exp.location && exp.location.trim()) return exp.location.trim();
  const payerName = exp.payers[0]?.displayName.split(' ')[0] ?? 'Alguien';
  return `${payerName} ${formatMoney(exp.amount, exp.currency)}`;
}

export function ExpensesTab({
  trip,
  pendingExpenses,
  onEdit,
  onRefreshPending
}: {
  trip: TripDetailDTO;
  pendingExpenses: OfflineExpensePayload[];
  onEdit: (expense: SerializedExpense) => void;
  onRefreshPending: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterPayer, setFilterPayer] = useState('');
  const [filterCurrency, setFilterCurrency] = useState('');
  const [filterParticipant, setFilterParticipant] = useState('');
  const [filterPreTrip, setFilterPreTrip] = useState(false);
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  const activeFilterCount = [
    filterCategory,
    filterPayer,
    filterCurrency,
    filterParticipant,
    filterPreTrip ? '1' : '',
    filterFrom,
    filterTo
  ].filter(Boolean).length;

  const clearFilters = () => {
    setFilterCategory('');
    setFilterPayer('');
    setFilterCurrency('');
    setFilterParticipant('');
    setFilterPreTrip(false);
    setFilterFrom('');
    setFilterTo('');
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trip.expenses.filter((exp) => {
      if (filterCategory && exp.categoryId !== filterCategory) return false;
      if (filterPayer && !exp.payers.some((p) => p.memberId === filterPayer))
        return false;
      if (filterCurrency && exp.currency !== filterCurrency) return false;
      if (
        filterParticipant &&
        !exp.splits.some((s) => s.memberId === filterParticipant)
      )
        return false;
      if (filterPreTrip && !exp.isPreTrip) return false;
      if (filterFrom && exp.occurredAt.slice(0, 10) < filterFrom) return false;
      if (filterTo && exp.occurredAt.slice(0, 10) > filterTo) return false;

      if (q) {
        const haystack = [
          exp.title,
          exp.categoryName,
          exp.location,
          exp.notes,
          ...exp.payers.map((p) => p.displayName)
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    trip.expenses,
    query,
    filterCategory,
    filterPayer,
    filterCurrency,
    filterParticipant,
    filterPreTrip,
    filterFrom,
    filterTo
  ]);

  const handleDuplicate = (expenseId: string) => {
    startTransition(async () => {
      const res = await duplicateExpenseAction(trip.id, expenseId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Gasto duplicado');
      router.refresh();
    });
  };

  const handleDelete = (expenseId: string) => {
    startTransition(async () => {
      const res = await deleteExpenseAction(trip.id, expenseId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Gasto eliminado');
      router.refresh();
    });
  };

  const memberNameById = useMemo(
    () => new Map(trip.members.map((m) => [m.id, m.displayName])),
    [trip.members]
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar gasto..."
            className="pl-9"
          />
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="default" className="shrink-0">
              <Filter className="h-4 w-4" />
              <span className="hidden sm:inline">Filtros</span>
              {activeFilterCount > 0 && (
                <Badge variant="default" className="ml-0.5 px-1.5 py-0 text-[10px] tabular-nums">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Filtros</span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs text-primary hover:underline"
                >
                  Limpiar
                </button>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Categoría</Label>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="">Todas</option>
                {trip.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Pagó</Label>
                <select
                  value={filterPayer}
                  onChange={(e) => setFilterPayer(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="">Todos</option>
                  {trip.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Participó</Label>
                <select
                  value={filterParticipant}
                  onChange={(e) => setFilterParticipant(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="">Todos</option>
                  {trip.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {trip.allowedCurrencies.length > 1 && (
              <div className="space-y-1">
                <Label className="text-xs">Moneda</Label>
                <select
                  value={filterCurrency}
                  onChange={(e) => setFilterCurrency(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="">Todas</option>
                  {trip.allowedCurrencies.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Desde</Label>
                <DatePicker
                  value={filterFrom}
                  onChange={setFilterFrom}
                  clearable
                  placeholder="Desde"
                  className="h-8 px-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hasta</Label>
                <DatePicker
                  value={filterTo}
                  min={filterFrom || undefined}
                  onChange={setFilterTo}
                  clearable
                  placeholder="Hasta"
                  className="h-8 px-2 text-xs"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={filterPreTrip}
                onChange={(e) => setFilterPreTrip(e.target.checked)}
                className="rounded border-input text-primary focus:ring-ring"
              />
              Solo pre-viaje
            </label>
          </PopoverContent>
        </Popover>
      </div>

      {/* Pending offline queue items */}
      {pendingExpenses.length > 0 && (
        <div className="space-y-2">
          {pendingExpenses.map((item) => {
            const payerLabel =
              memberNameById.get(item.payers[0]?.memberId ?? '')?.split(' ')[0] ??
              'Varios';
            const label =
              item.title ||
              item.location ||
              `${payerLabel} ${formatMoney(item.amount, item.currency)}`;

            return (
              <Card
                key={item.clientId}
                className="flex items-center justify-between gap-3 border-dashed p-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate text-sm font-medium">{label}</span>
                    <Badge variant="warning">Pendiente sync</Badge>
                  </div>
                  {item.syncError && (
                    <p className="text-xs text-negative">{item.syncError}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">
                    {formatMoney(item.amount, item.currency)}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-negative"
                    onClick={async () => {
                      await removePendingExpense(item.clientId);
                      onRefreshPending();
                    }}
                    aria-label="Descartar pendiente"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {filtered.length === 0 && pendingExpenses.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">
            {trip.expenses.length === 0
              ? 'Todavía no hay gastos'
              : 'Sin resultados para ese filtro'}
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((exp) => {
            const canEditOrDelete =
              trip.status === 'ACTIVE' &&
              !exp.settlementId &&
              (trip.myRole === 'ADMIN' || exp.createdById === trip.myUserId);
            const canDuplicate = trip.status === 'ACTIVE';
            const payerSummary =
              exp.payers.length > 1
                ? `${exp.payers.length} pagadores`
                : exp.payers[0]?.displayName.split(' ')[0] ?? '—';

            return (
              <Card key={exp.id} className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary"
                    >
                      <CategoryIcon
                        name={exp.categoryIcon}
                        className="h-4 w-4"
                        style={
                          exp.categoryColor
                            ? { color: exp.categoryColor }
                            : undefined
                        }
                      />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium leading-tight">
                          {getExpenseLabel(exp)}
                        </span>
                        {exp.isPreTrip && (
                          <Badge variant="outline">Pre-viaje</Badge>
                        )}
                        {exp.payers.length > 1 && (
                          <Users
                            className="h-3.5 w-3.5 text-muted-foreground"
                            aria-label="Múltiples pagadores"
                          />
                        )}
                        {exp.settlementId && (
                          <Lock
                            className="h-3.5 w-3.5 text-muted-foreground"
                            aria-label="Consolidado"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>Pagó {payerSummary}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {formatDateTimeAR(exp.occurredAt)}
                        </span>
                        {exp.location && (
                          <>
                            <span>·</span>
                            <span className="truncate">{exp.location}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums">
                      {formatMoney(exp.amount, exp.currency)}
                    </p>
                    {exp.currency !== trip.baseCurrency && (
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {formatMoney(exp.baseAmount, trip.baseCurrency)}
                      </p>
                    )}
                  </div>
                </div>

                {(canDuplicate || canEditOrDelete) && (
                  <div className="mt-2.5 flex items-center justify-end gap-1 border-t border-border pt-2">
                    {canDuplicate && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground"
                        onClick={() => handleDuplicate(exp.id)}
                        disabled={isPending}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplicar
                      </Button>
                    )}
                    {canEditOrDelete && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground"
                          onClick={() => onEdit(exp)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-negative"
                          onClick={() => handleDelete(exp.id)}
                          disabled={isPending}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

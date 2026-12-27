'use client';

import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Users
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  createExpenseAction,
  updateExpenseAction
} from '@/app/app/viajes/[tripId]/actions';
import { CategoryIcon } from '@/components/category-icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { evaluateAmountExpression } from '@/lib/calc';
import {
  PRIORITY_CURRENCIES,
  getCurrencyMeta
} from '@/lib/constants';
import { enqueueOfflineExpense } from '@/lib/offline-queue';
import { computeExpenseSplits, toCents, fromCents } from '@/lib/settlement-math';
import type {
  FxSource,
  SerializedExpense,
  SplitType,
  TripDetailDTO
} from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';

const SPLIT_LABELS: Record<SplitType, string> = {
  EQUAL: 'Iguales',
  EXACT: 'Exacto',
  PERCENT: 'Porcentaje',
  SHARES: 'Partes',
  FULL_FOR_OTHER: 'Para otro'
};

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ExpenseDrawer({
  open,
  onOpenChange,
  trip,
  editingExpense,
  onQueuedOffline
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: TripDetailDTO;
  editingExpense?: SerializedExpense | null;
  onQueuedOffline?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const defaultPayerId = useMemo(() => {
    const mostNeg = [...trip.openNets].sort((a, b) => a.netBase - b.netBase)[0];
    if (mostNeg && mostNeg.netBase < -0.004) return mostNeg.memberId;
    return trip.myMemberId;
  }, [trip.myMemberId, trip.openNets]);

  const activeCategories = useMemo(
    () => trip.categories.filter((c) => !c.isArchived),
    [trip.categories]
  );

  const orderedCurrencies = useMemo(() => {
    const priority = PRIORITY_CURRENCIES.map((c) => c.code);
    const allowed = trip.allowedCurrencies;
    const first = allowed.filter((c) => (priority as readonly string[]).includes(c));
    const rest = allowed.filter((c) => !(priority as readonly string[]).includes(c));
    return [...first, ...rest].map((code) => getCurrencyMeta(code));
  }, [trip.allowedCurrencies]);

  const [amountExpr, setAmountExpr] = useState('');
  const [currency, setCurrency] = useState(trip.baseCurrency);
  const [fxRateInput, setFxRateInput] = useState('1');
  const [fxSource, setFxSource] = useState<FxSource>('IDENTITY');
  const [multiPayer, setMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(defaultPayerId);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});

  const [splitExpanded, setSplitExpanded] = useState(false);
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [splitValues, setSplitValues] = useState<Record<string, string>>({});
  const [fullForMemberId, setFullForMemberId] = useState(trip.myMemberId);

  const [showDate, setShowDate] = useState(false);
  const [occurredAtLocal, setOccurredAtLocal] = useState(toLocalDateTimeInput());
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      if (editingExpense) {
        setAmountExpr(String(editingExpense.amount));
      setCurrency(editingExpense.currency);
      setFxRateInput(String(editingExpense.fxRateToBase));
      setFxSource(editingExpense.fxSource);
      const isMulti = editingExpense.payers.length > 1;
      setMultiPayer(isMulti);
      setSinglePayerId(editingExpense.payers[0]?.memberId ?? defaultPayerId);
      const pa: Record<string, string> = {};
      for (const p of editingExpense.payers) {
        pa[p.memberId] = String(p.amount);
      }
      setPayerAmounts(pa);

      setSplitType(editingExpense.splitType);
      setSplitExpanded(editingExpense.splitType !== 'EQUAL' || editingExpense.splits.length !== trip.members.length);
      setSelectedMembers(editingExpense.splits.map((s) => s.memberId));
      const sv: Record<string, string> = {};
      for (const s of editingExpense.splits) {
        if (editingExpense.splitType === 'EXACT') sv[s.memberId] = String(s.amount);
        else if (editingExpense.splitType === 'PERCENT') sv[s.memberId] = String(s.percentage ?? '');
        else if (editingExpense.splitType === 'SHARES') sv[s.memberId] = String(s.shares ?? 1);
      }
      setSplitValues(sv);
      if (editingExpense.splitType === 'FULL_FOR_OTHER' && editingExpense.splits[0]) {
        setFullForMemberId(editingExpense.splits[0].memberId);
      }
      setOccurredAtLocal(toLocalDateTimeInput(editingExpense.occurredAt));
      setShowDate(false);
      setTitle(editingExpense.title ?? '');
      setCategoryId(editingExpense.categoryId);
      setLocation(editingExpense.location ?? '');
      setNotes(editingExpense.notes ?? '');
    } else {
      setAmountExpr('');
      setCurrency(trip.baseCurrency);
      setFxRateInput('1');
      setFxSource('IDENTITY');
      setMultiPayer(false);
      setSinglePayerId(defaultPayerId);
      setPayerAmounts({});
      setSplitType('EQUAL');
      setSplitExpanded(false);
      setSelectedMembers(trip.members.map((m) => m.id));
      const defaultShares: Record<string, string> = {};
      for (const m of trip.members) defaultShares[m.id] = '1';
      setSplitValues(defaultShares);
      const other = trip.members.find((m) => m.id !== defaultPayerId) ?? trip.members[0];
      setFullForMemberId(other?.id ?? trip.myMemberId);
      setOccurredAtLocal(toLocalDateTimeInput());
      setShowDate(false);
      setTitle('');
      setCategoryId(null);
      setLocation('');
      setNotes('');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, editingExpense, defaultPayerId, trip.baseCurrency, trip.members, trip.myMemberId]);

  const handleCurrencyChange = (next: string) => {
    setCurrency(next);
    if (next === trip.baseCurrency) {
      setFxRateInput('1');
      setFxSource('IDENTITY');
    } else if (trip.fixedFxRates[next]) {
      setFxRateInput(String(trip.fixedFxRates[next]));
      setFxSource('FIXED');
    } else {
      setFxRateInput('');
      setFxSource('API');
    }
  };

  const evalResult = useMemo(
    () => (amountExpr.trim() ? evaluateAmountExpression(amountExpr) : null),
    [amountExpr]
  );

  const numericAmount = evalResult?.ok ? evalResult.value : 0;
  const hasOperator = /[+\-*/×÷−()]/.test(amountExpr);

  const parsedFxRate = useMemo(() => {
    if (currency === trip.baseCurrency) return 1;
    if (!fxRateInput.trim()) return null;
    const n = Number(fxRateInput.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [currency, fxRateInput, trip.baseCurrency]);

  const splitChipLabel = useMemo(() => {
    if (splitType === 'EQUAL') {
      const countLabel =
        selectedMembers.length === trip.members.length
          ? 'Todos'
          : `${selectedMembers.length}/${trip.members.length}`;
      return `Iguales · ${countLabel}`;
    }
    if (splitType === 'FULL_FOR_OTHER') {
      const target = trip.members.find((m) => m.id === fullForMemberId);
      return `Para ${target?.displayName.split(' ')[0] ?? 'otro'}`;
    }
    return SPLIT_LABELS[splitType];
  }, [splitType, selectedMembers.length, trip.members, fullForMemberId]);

  const multiPayerSumCents = useMemo(() => {
    let total = 0;
    for (const m of trip.members) {
      const raw = (payerAmounts[m.id] ?? '').trim();
      if (!raw) continue;
      const n = Number(raw.replace(',', '.'));
      if (Number.isFinite(n) && n > 0) total += toCents(n);
    }
    return total;
  }, [payerAmounts, trip.members]);

  const toggleSplitMember = (memberId: string) => {
    setSelectedMembers((prev) => {
      if (prev.includes(memberId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== memberId);
      }
      return [...prev, memberId];
    });
  };

  const buildPayload = () => {
    if (!evalResult || !evalResult.ok || evalResult.value <= 0) {
      return { ok: false as const, error: evalResult && !evalResult.ok ? evalResult.error : 'Ingresá un monto mayor a 0' };
    }

    const totalAmount = evalResult.value;
    const totalCents = toCents(totalAmount);

    const payers = multiPayer
      ? trip.members
          .map((m) => ({
            memberId: m.id,
            amount: Number((payerAmounts[m.id] ?? '0').replace(',', '.')) || 0
          }))
          .filter((p) => p.amount > 0)
      : [{ memberId: singlePayerId, amount: totalAmount }];

    const payerSum = payers.reduce((acc, p) => acc + toCents(p.amount), 0);
    if (payers.length === 0 || payerSum !== totalCents) {
      return {
        ok: false as const,
        error: `Los pagos suman ${formatMoney(fromCents(payerSum), currency)} y el total es ${formatMoney(totalAmount, currency)}`
      };
    }

    let entries: Array<{
      memberId: string;
      amount?: number;
      percentage?: number;
      shares?: number;
    }> = [];

    if (splitType === 'EQUAL') {
      entries = selectedMembers.map((memberId) => ({ memberId }));
    } else if (splitType === 'FULL_FOR_OTHER') {
      entries = [{ memberId: fullForMemberId }];
    } else if (splitType === 'EXACT') {
      entries = selectedMembers.map((memberId) => ({
        memberId,
        amount: Number((splitValues[memberId] ?? '0').replace(',', '.')) || 0
      }));
    } else if (splitType === 'PERCENT') {
      entries = selectedMembers.map((memberId) => ({
        memberId,
        percentage: Number((splitValues[memberId] ?? '0').replace(',', '.')) || 0
      }));
    } else if (splitType === 'SHARES') {
      entries = selectedMembers.map((memberId) => ({
        memberId,
        shares: Number((splitValues[memberId] ?? '0').replace(',', '.')) || 0
      }));
    }

    const splitCheck = computeExpenseSplits({
      totalCents,
      splitType,
      entries
    });
    if (!splitCheck.ok) {
      return { ok: false as const, error: splitCheck.error };
    }

    const occurredIso = new Date(occurredAtLocal).toISOString();

    return {
      ok: true as const,
      data: {
        title: title.trim() || null,
        categoryId: categoryId || null,
        location: location.trim() || null,
        notes: notes.trim() || null,
        amount: totalAmount,
        currency,
        fxRateToBase: currency === trip.baseCurrency ? 1 : parsedFxRate,
        fxSource:
          currency === trip.baseCurrency
            ? ('IDENTITY' as FxSource)
            : parsedFxRate !== null && fxSource === 'API'
              ? ('MANUAL' as FxSource)
              : fxSource,
        splitType,
        occurredAt: occurredIso,
        payers,
        splits: entries
      }
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const built = buildPayload();
    if (!built.ok) {
      toast.error(built.error);
      return;
    }

    const payload = built.data;

    // Offline enqueue (create only)
    if (!editingExpense && typeof navigator !== 'undefined' && !navigator.onLine) {
      const clientId = crypto.randomUUID();
      enqueueOfflineExpense({
        clientId,
        tripId: trip.id,
        ...payload,
        queuedAt: new Date().toISOString()
      }).then(() => {
        toast.success('Guardado sin conexión');
        onQueuedOffline?.();
        onOpenChange(false);
      });
      return;
    }

    startTransition(async () => {
      try {
        if (editingExpense) {
          const res = await updateExpenseAction(trip.id, editingExpense.id, payload);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success('Gasto actualizado');
        } else {
          const clientId = crypto.randomUUID();
          const res = await createExpenseAction(trip.id, {
            clientId,
            ...payload
          });
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success('Gasto registrado');
        }
        onOpenChange(false);
        router.refresh();
      } catch {
        if (!editingExpense) {
          await enqueueOfflineExpense({
            clientId: crypto.randomUUID(),
            tripId: trip.id,
            ...payload,
            queuedAt: new Date().toISOString()
          });
          toast.success('Guardado sin conexión');
          onQueuedOffline?.();
          onOpenChange(false);
        } else {
          toast.error('Error al guardar el gasto');
        }
      }
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto w-full max-w-xl overflow-y-auto p-0 sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:max-h-[90vh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border"
      >
        <form onSubmit={handleSubmit} className="space-y-4 p-5 pt-4">
          <div className="pr-8">
            <h2 className="text-base font-semibold">
              {editingExpense ? 'Editar gasto' : 'Nuevo gasto'}
            </h2>
          </div>

          {/* Amount + Currency */}
          <div className="space-y-1.5">
            <div className="flex items-stretch gap-2">
              <div className="relative flex-1">
                <Input
                  value={amountExpr}
                  onChange={(e) => setAmountExpr(e.target.value)}
                  placeholder="0"
                  inputMode="decimal"
                  autoFocus
                  className="h-14 text-2xl font-semibold tabular-nums"
                  aria-label="Monto"
                />
              </div>
              {trip.allowedCurrencies.length > 1 && (
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="h-14 rounded-lg border border-input bg-background px-3 text-sm font-medium"
                  aria-label="Moneda"
                >
                  {orderedCurrencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.code}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex min-h-[18px] items-center justify-between text-xs">
              {evalResult && evalResult.ok && hasOperator ? (
                <span className="font-medium text-positive tabular-nums">
                  = {formatMoney(evalResult.value, currency)}
                </span>
              ) : evalResult && !evalResult.ok && amountExpr.trim() ? (
                <span className="text-negative">{evalResult.error}</span>
              ) : (
                <span className="text-muted-foreground">
                  Soporta sumas: 1500+800
                </span>
              )}

              {currency !== trip.baseCurrency && numericAmount > 0 && parsedFxRate && (
                <span className="text-muted-foreground tabular-nums">
                  ≈ {formatMoney(numericAmount * parsedFxRate, trip.baseCurrency)}
                </span>
              )}
            </div>

            {currency !== trip.baseCurrency && (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs">
                <span className="shrink-0 text-muted-foreground">
                  1 {currency} =
                </span>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={fxRateInput}
                  onChange={(e) => {
                    setFxRateInput(e.target.value);
                    setFxSource('MANUAL');
                  }}
                  placeholder="Cotización auto"
                  className="h-7 w-28 text-xs tabular-nums"
                />
                <span className="shrink-0 text-muted-foreground">
                  {trip.baseCurrency}
                </span>
              </div>
            )}
          </div>

          {/* Payer row */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs text-muted-foreground">Pagó</Label>
              <button
                type="button"
                onClick={() => setMultiPayer((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors',
                  multiPayer
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border text-muted-foreground hover:bg-secondary'
                )}
                aria-label="Múltiples pagadores"
              >
                <Users className="h-3 w-3" />
                <span>{multiPayer ? 'Varios' : 'Uno'}</span>
              </button>
            </div>

            {!multiPayer ? (
              <div className="flex flex-wrap gap-1.5">
                {trip.members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSinglePayerId(m.id)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      singlePayerId === m.id
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card hover:bg-secondary'
                    )}
                  >
                    {m.displayName.split(' ')[0]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2 rounded-lg border border-border bg-secondary/40 p-3">
                {trip.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm">{m.displayName}</span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={payerAmounts[m.id] ?? ''}
                      onChange={(e) =>
                        setPayerAmounts((prev) => ({
                          ...prev,
                          [m.id]: e.target.value
                        }))
                      }
                      placeholder="0"
                      className="h-8 w-28 text-right text-sm tabular-nums"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs tabular-nums">
                  <span className="text-muted-foreground">Restante</span>
                  <span
                    className={cn(
                      'font-semibold',
                      numericAmount > 0 &&
                        toCents(numericAmount) - multiPayerSumCents === 0
                        ? 'text-positive'
                        : 'text-negative'
                    )}
                  >
                    {formatMoney(
                      fromCents(toCents(numericAmount) - multiPayerSumCents),
                      currency
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Split selector chip & expandable panel */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setSplitExpanded((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm transition-colors hover:bg-secondary/70"
            >
              <span className="font-medium">{splitChipLabel}</span>
              {splitExpanded ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>

            {splitExpanded && (
              <div className="space-y-3 rounded-lg border border-border p-3">
                <div className="flex flex-wrap gap-1">
                  {(['EQUAL', 'EXACT', 'PERCENT', 'SHARES', 'FULL_FOR_OTHER'] as SplitType[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setSplitType(st)}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                          splitType === st
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
                        )}
                      >
                        {SPLIT_LABELS[st]}
                      </button>
                    )
                  )}
                </div>

                {splitType === 'FULL_FOR_OTHER' ? (
                  <div className="flex flex-wrap gap-1.5">
                    {trip.members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setFullForMemberId(m.id)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                          fullForMemberId === m.id
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card hover:bg-secondary'
                        )}
                      >
                        {m.displayName}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {trip.members.map((m) => {
                      const included = selectedMembers.includes(m.id);
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-3"
                        >
                          <label className="flex min-w-0 items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={included}
                              onChange={() => toggleSplitMember(m.id)}
                              className="rounded border-input text-primary focus:ring-ring"
                            />
                            <span className="truncate">{m.displayName}</span>
                          </label>

                          {splitType !== 'EQUAL' && included && (
                            <div className="flex items-center gap-1">
                              <Input
                                type="text"
                                inputMode="decimal"
                                value={splitValues[m.id] ?? ''}
                                onChange={(e) =>
                                  setSplitValues((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value
                                  }))
                                }
                                placeholder={splitType === 'SHARES' ? '1' : '0'}
                                className="h-8 w-24 text-right text-xs tabular-nums"
                              />
                              {splitType === 'PERCENT' && (
                                <span className="text-xs text-muted-foreground">%</span>
                              )}
                              {splitType === 'SHARES' && (
                                <span className="text-xs text-muted-foreground">p</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Title & Category */}
          <div className="space-y-2">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título (opcional)"
              maxLength={120}
            />

            {activeCategories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeCategories.map((cat) => {
                  const active = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(active ? null : cat.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'border-border bg-card text-foreground hover:bg-secondary'
                      )}
                    >
                      <CategoryIcon
                        name={cat.icon}
                        className="h-3.5 w-3.5"
                        style={{ color: cat.color }}
                      />
                      <span>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Optional Location, Date, Notes */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Lugar (opcional)"
              maxLength={120}
            />
            <Button
              type="button"
              variant="outline"
              size="default"
              className="justify-start font-normal text-muted-foreground"
              onClick={() => setShowDate((v) => !v)}
            >
              <Calendar className="h-4 w-4" />
              <span className="truncate tabular-nums">
                {new Date(occurredAtLocal).toLocaleString('es-AR', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </Button>
          </div>

          {showDate && (
            <div className="space-y-1">
              <Label htmlFor="exp-date" className="text-xs text-muted-foreground">
                Fecha y hora del gasto
              </Label>
              <Input
                id="exp-date"
                type="datetime-local"
                value={occurredAtLocal}
                onChange={(e) => setOccurredAtLocal(e.target.value)}
              />
            </div>
          )}

          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Nota (opcional)"
            rows={2}
            maxLength={1000}
          />

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending
                ? 'Guardando...'
                : editingExpense
                  ? 'Guardar cambios'
                  : 'Agregar gasto'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

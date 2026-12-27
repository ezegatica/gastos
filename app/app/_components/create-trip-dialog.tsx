'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { createTripAction } from '@/app/app/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ARS_RATE_SOURCES,
  EXTRA_CURRENCIES,
  PRIORITY_CURRENCIES
} from '@/lib/constants';
import type { TripSummaryCard } from '@/lib/types';
import { cn } from '@/lib/utils';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function plusDaysIso(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function CreateTripDialog({
  open,
  onOpenChange,
  existingTrips
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingTrips: TripSummaryCard[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(plusDaysIso(5));
  const [allowedCurrencies, setAllowedCurrencies] = useState<string[]>(['ARS']);
  const [baseCurrency, setBaseCurrency] = useState('ARS');
  const [arsRateSource, setArsRateSource] = useState('bolsa');
  const [budgetPerPerson, setBudgetPerPerson] = useState('');
  const [requireReceiverConfirm, setRequireReceiverConfirm] = useState(true);
  const [cloneFromTripId, setCloneFromTripId] = useState('');
  const [showExtraCurrencies, setShowExtraCurrencies] = useState(false);

  const toggleCurrency = (code: string) => {
    setAllowedCurrencies((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) return prev;
        const next = prev.filter((c) => c !== code);
        if (!next.includes(baseCurrency)) {
          setBaseCurrency(next[0]);
        }
        return next;
      }
      return [...prev, code];
    });
  };

  const handleCloneChange = (tripId: string) => {
    setCloneFromTripId(tripId);
    const source = existingTrips.find((t) => t.id === tripId);
    if (source) {
      setAllowedCurrencies(source.allowedCurrencies);
      setBaseCurrency(source.baseCurrency);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Ingresá un nombre');
      return;
    }
    if (endDate < startDate) {
      toast.error('La fecha de fin debe ser posterior al inicio');
      return;
    }

    const budgetNum = budgetPerPerson.trim()
      ? Number(budgetPerPerson.replace(',', '.'))
      : null;

    if (budgetNum !== null && (!Number.isFinite(budgetNum) || budgetNum <= 0)) {
      toast.error('Presupuesto inválido');
      return;
    }

    startTransition(async () => {
      const res = await createTripAction({
        name: name.trim(),
        startDate,
        endDate,
        baseCurrency,
        allowedCurrencies,
        arsRateSource,
        budgetPerPerson: budgetNum,
        requireReceiverConfirm,
        cloneFromTripId: cloneFromTripId || null
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success('Viaje creado');
      onOpenChange(false);
      setName('');
      setBudgetPerPerson('');
      setCloneFromTripId('');
      router.push(`/app/viajes/${res.data.tripId}?invitar=1`);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Nuevo viaje</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="trip-name">Nombre</Label>
            <Input
              id="trip-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Bariloche 2026"
              maxLength={80}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="trip-start">Inicio</Label>
              <DatePicker
                id="trip-start"
                value={startDate}
                onChange={(next) => {
                  setStartDate(next);
                  if (next > endDate) setEndDate(next);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trip-end">Fin</Label>
              <DatePicker
                id="trip-end"
                value={endDate}
                min={startDate}
                onChange={setEndDate}
              />
            </div>
          </div>

          {existingTrips.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border bg-secondary/40 p-3">
              <div className="space-y-1.5">
                <Label htmlFor="clone-trip">Clonar configuración</Label>
                <select
                  id="clone-trip"
                  value={cloneFromTripId}
                  onChange={(e) => handleCloneChange(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="">Ninguno</option>
                  {existingTrips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label>Monedas habilitadas</Label>
            <div className="flex flex-wrap gap-1.5">
              {PRIORITY_CURRENCIES.map((c) => {
                const selected = allowedCurrencies.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => toggleCurrency(c.code)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-secondary'
                    )}
                  >
                    <span>{c.flag}</span>
                    <span>{c.code}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setShowExtraCurrencies((v) => !v)}
                className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {showExtraCurrencies ? 'Menos' : 'Más monedas'}
              </button>
            </div>

            {showExtraCurrencies && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {EXTRA_CURRENCIES.map((c) => {
                  const selected = allowedCurrencies.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => toggleCurrency(c.code)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-secondary'
                      )}
                    >
                      <span>{c.flag}</span>
                      <span>{c.code}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="base-currency">Moneda base</Label>
              <select
                id="base-currency"
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {allowedCurrencies.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ars-source">Dólar ARS</Label>
              <select
                id="ars-source"
                value={arsRateSource}
                onChange={(e) => setArsRateSource(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {ARS_RATE_SOURCES.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="budget-person">
              Presupuesto por persona ({baseCurrency})
            </Label>
            <Input
              id="budget-person"
              type="text"
              inputMode="decimal"
              value={budgetPerPerson}
              onChange={(e) => setBudgetPerPerson(e.target.value)}
              placeholder="Opcional"
              className="tabular-nums"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={requireReceiverConfirm}
              onChange={(e) => setRequireReceiverConfirm(e.target.checked)}
              className="rounded border-input text-primary focus:ring-ring"
            />
            <span>Pedir confirmación del receptor al pagar</span>
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Creando...' : 'Crear viaje'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

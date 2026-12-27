'use client';

import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { toast } from 'sonner';
import { CopyButton } from '@/components/copy-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { TripDetailDTO } from '@/lib/types';
import { formatDateShort, formatMoney } from '@/lib/utils';

const CHART_PALETTE = ['#4B5842', '#8FB339', '#6E7F5B', '#B7CE63', '#7D8478', '#46727A'];

export function SummaryTab({ trip }: { trip: TripDetailDTO }) {
  const [includePreTrip, setIncludePreTrip] = useState(false);
  const [convAmount, setConvAmount] = useState('100');
  const [convFrom, setConvFrom] = useState(
    trip.allowedCurrencies.find((c) => c !== trip.baseCurrency) ?? trip.baseCurrency
  );
  const [convTo, setConvTo] = useState(trip.baseCurrency);

  const [textOpen, setTextOpen] = useState(false);
  const [plainText, setPlainText] = useState('');
  const [loadingText, setLoadingText] = useState(false);

  const { preTripExpenses, inTripExpenses, preTripTotalBase } = useMemo(() => {
    const pre: TripDetailDTO['expenses'] = [];
    const inT: TripDetailDTO['expenses'] = [];
    let preTotal = 0;
    for (const exp of trip.expenses) {
      if (exp.isPreTrip) {
        pre.push(exp);
        preTotal += exp.baseAmount;
      } else {
        inT.push(exp);
      }
    }
    return {
      preTripExpenses: pre,
      inTripExpenses: inT,
      preTripTotalBase: Math.round(preTotal * 100) / 100
    };
  }, [trip.expenses]);

  const hasPreTrip = preTripExpenses.length > 0;
  const activeExpenses =
    !hasPreTrip || includePreTrip ? trip.expenses : inTripExpenses;

  const activeTotalBase = useMemo(() => {
    if (!hasPreTrip || includePreTrip) return trip.totalSpentBase;
    return (
      Math.round(
        activeExpenses.reduce((sum, exp) => sum + exp.baseAmount, 0) * 100
      ) / 100
    );
  }, [hasPreTrip, includePreTrip, trip.totalSpentBase, activeExpenses]);

  const dayCount = useMemo(() => {
    const start = new Date(`${trip.startDate}T00:00:00Z`).getTime();
    const end = new Date(`${trip.endDate}T00:00:00Z`).getTime();
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 1;
    return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
  }, [trip.startDate, trip.endDate]);

  const memberCount = Math.max(1, trip.members.length);
  const dailyGroup = activeTotalBase / dayCount;
  const dailyPerPerson = dailyGroup / memberCount;
  const totalBudget = trip.budgetPerPerson
    ? trip.budgetPerPerson * memberCount
    : null;
  const budgetPct = totalBudget
    ? Math.min(100, (activeTotalBase / totalBudget) * 100)
    : 0;

  // By category
  const byCategory = useMemo(() => {
    const map = new Map<string, { name: string; total: number; color: string }>();
    for (const exp of activeExpenses) {
      const key = exp.categoryId ?? 'none';
      const existing = map.get(key);
      if (existing) {
        existing.total += exp.baseAmount;
      } else {
        map.set(key, {
          name: exp.categoryName ?? 'Sin categoría',
          total: exp.baseAmount,
          color: exp.categoryColor ?? '#7D8478'
        });
      }
    }
    return Array.from(map.values())
      .map((item) => ({ ...item, total: Math.round(item.total * 100) / 100 }))
      .sort((a, b) => b.total - a.total);
  }, [activeExpenses]);

  // Daily evolution
  const byDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of activeExpenses) {
      const day = exp.occurredAt.slice(0, 10);
      map.set(day, (map.get(day) ?? 0) + exp.baseAmount);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, total]) => ({
        date,
        label: formatDateShort(date),
        total: Math.round(total * 100) / 100
      }));
  }, [activeExpenses]);

  // Paid vs consumed
  const paidVsConsumed = useMemo(() => {
    if (!hasPreTrip || includePreTrip) {
      return trip.totalNets.map((m) => ({
        name: m.displayName.split(' ')[0],
        pagado: Math.round(m.paidBase * 100) / 100,
        consumido: Math.round(m.consumedBase * 100) / 100
      }));
    }

    const paid = new Map<string, number>();
    const consumed = new Map<string, number>();
    for (const exp of activeExpenses) {
      for (const p of exp.payers) {
        paid.set(p.memberId, (paid.get(p.memberId) ?? 0) + p.baseAmount);
      }
      for (const s of exp.splits) {
        consumed.set(s.memberId, (consumed.get(s.memberId) ?? 0) + s.baseAmount);
      }
    }
    return trip.members.map((m) => ({
      name: m.displayName.split(' ')[0],
      pagado: Math.round((paid.get(m.id) ?? 0) * 100) / 100,
      consumido: Math.round((consumed.get(m.id) ?? 0) * 100) / 100
    }));
  }, [hasPreTrip, includePreTrip, trip.totalNets, trip.members, activeExpenses]);

  // Known FX rates to base (from fixedFxRates or latest expense)
  const fxToBase = useMemo(() => {
    const rates: Record<string, number> = { [trip.baseCurrency]: 1 };
    for (const exp of trip.expenses) {
      if (exp.currency !== trip.baseCurrency && exp.fxRateToBase > 0 && !rates[exp.currency]) {
        rates[exp.currency] = exp.fxRateToBase;
      }
    }
    for (const [code, rate] of Object.entries(trip.fixedFxRates)) {
      if (rate > 0) rates[code] = rate;
    }
    return rates;
  }, [trip.baseCurrency, trip.expenses, trip.fixedFxRates]);

  const convertedValue = useMemo(() => {
    const amount = Number(convAmount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount < 0) return null;
    const fromRate = fxToBase[convFrom];
    const toRate = fxToBase[convTo];
    if (!fromRate || !toRate) return null;
    return (amount * fromRate) / toRate;
  }, [convAmount, convFrom, convTo, fxToBase]);

  const openTextExport = async () => {
    setLoadingText(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}/export?format=txt`);
      if (!res.ok) {
        toast.error('No se pudo generar el resumen');
        return;
      }
      const text = await res.text();
      setPlainText(text);
      setTextOpen(true);
    } catch {
      toast.error('Error al generar el resumen');
    } finally {
      setLoadingText(false);
    }
  };

  const downloadPlainText = () => {
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trip.name.toLowerCase().replace(/\s+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {hasPreTrip && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-secondary p-1">
            <button
              type="button"
              onClick={() => setIncludePreTrip(false)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                !includePreTrip
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              En viaje
            </button>
            <button
              type="button"
              onClick={() => setIncludePreTrip(true)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                includePreTrip
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Todo
            </button>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            Pre-viaje: {formatMoney(preTripTotalBase, trip.baseCurrency)}
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Total gastado</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {formatMoney(activeTotalBase, trip.baseCurrency)}
          </p>
          {hasPreTrip && !includePreTrip && (
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Con pre-viaje: {formatMoney(trip.totalSpentBase, trip.baseCurrency)}
            </p>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Promedio diario grupo</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {formatMoney(dailyGroup, trip.baseCurrency, { decimals: 0 })}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Promedio diario persona</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {formatMoney(dailyPerPerson, trip.baseCurrency, { decimals: 0 })}
          </p>
        </Card>
      </div>

      {/* Budget bar */}
      {totalBudget && (
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Presupuesto</span>
            <span className="tabular-nums text-muted-foreground">
              {formatMoney(activeTotalBase, trip.baseCurrency, { decimals: 0 })} /{' '}
              {formatMoney(totalBudget, trip.baseCurrency, { decimals: 0 })}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={`h-full rounded-full transition-colors ${
                activeTotalBase > totalBudget ? 'bg-negative' : 'bg-primary'
              }`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
        </Card>
      )}

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        {byCategory.length > 0 && (
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold">Por categoría</h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byCategory}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="hsl(var(--border))"
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={92}
                    tick={{ fontSize: 11, fill: 'hsl(var(--foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) =>
                      formatMoney(Number(val ?? 0), trip.baseCurrency)
                    }
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '8px',
                      fontSize: '12px'
                    }}
                  />
                  <Bar dataKey="total" radius={[0, 4, 4, 0]}>
                    {byCategory.map((entry, idx) => (
                      <Cell
                        key={`${entry.name}-${idx}`}
                        fill={entry.color || CHART_PALETTE[idx % CHART_PALETTE.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        {byDay.length > 0 && (
          <Card className="space-y-3 p-4">
            <h3 className="text-sm font-semibold">Evolución diaria</h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={byDay}
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="hsl(var(--border))"
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) =>
                      formatMoney(Number(val ?? 0), trip.baseCurrency)
                    }
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '8px',
                      fontSize: '12px'
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="total"
                    stroke="#4B5842"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#8FB339' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
      </div>

      {paidVsConsumed.length > 0 && (
        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-semibold">Pagado vs consumido</h3>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={paidVsConsumed}
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="hsl(var(--border))"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: 'hsl(var(--foreground))' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val: unknown) =>
                    formatMoney(Number(val ?? 0), trip.baseCurrency)
                  }
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    borderColor: 'hsl(var(--border))',
                    borderRadius: '8px',
                    fontSize: '12px'
                  }}
                />
                <Bar dataKey="pagado" name="Pagado" fill="#4B5842" radius={[4, 4, 0, 0]} />
                <Bar dataKey="consumido" name="Consumido" fill="#B7CE63" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Currency converter */}
      {trip.allowedCurrencies.length > 1 && (
        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-semibold">Conversor rápido</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_110px_110px_1fr] sm:items-end">
            <div className="space-y-1">
              <Label className="text-xs">Monto</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={convAmount}
                onChange={(e) => setConvAmount(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">De</Label>
              <select
                value={convFrom}
                onChange={(e) => setConvFrom(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
              >
                {trip.allowedCurrencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">A</Label>
              <select
                value={convTo}
                onChange={(e) => setConvTo(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
              >
                {trip.allowedCurrencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-lg bg-secondary px-3 py-2 text-right text-sm font-semibold tabular-nums">
              {convertedValue !== null
                ? formatMoney(convertedValue, convTo)
                : 'Sin tasa'}
            </div>
          </div>
        </Card>
      )}

      {/* Exports */}
      <Card className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Exportar</h3>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`/api/trips/${trip.id}/export?format=xlsx`}>
              <FileSpreadsheet className="h-4 w-4" />
              Excel (.xlsx)
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/trips/${trip.id}/export?format=csv`}>
              <Download className="h-4 w-4" />
              CSV
            </a>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openTextExport}
            disabled={loadingText}
          >
            <FileText className="h-4 w-4" />
            Texto plano
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/trips/${trip.id}/export?format=pdf`}>
              <Download className="h-4 w-4" />
              PDF
            </a>
          </Button>
        </div>
      </Card>

      {/* Plain text preview dialog */}
      <Dialog open={textOpen} onOpenChange={setTextOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Resumen en texto</DialogTitle>
          </DialogHeader>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-secondary/50 p-3 font-mono text-xs leading-relaxed">
            {plainText}
          </pre>
          <DialogFooter>
            <CopyButton
              value={plainText}
              label="Copiar para WhatsApp"
              toastMessage="Copiado para WhatsApp"
            />
            <Button type="button" size="sm" onClick={downloadPlainText}>
              <Download className="h-3.5 w-3.5" />
              Descargar .txt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

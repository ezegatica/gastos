'use client';

import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  GitCompareArrows,
  List,
  Plus,
  Send
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  confirmTransferReceivedAction,
  createSettlementAction,
  markTransferPaidAction,
  recordDirectPaymentAction
} from '@/app/app/viajes/[tripId]/actions';
import { CopyButton } from '@/components/copy-button';
import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import type { SerializedTransfer, TripDetailDTO } from '@/lib/types';
import { formatDateTimeAR, formatMoney } from '@/lib/utils';
import { SettlementGraph } from './settlement-graph';

function TransferRow({
  transfer,
  trip,
  onMarkPaid,
  onConfirm,
  disabled
}: {
  transfer: SerializedTransfer;
  trip: TripDetailDTO;
  onMarkPaid: (transferId: string) => void;
  onConfirm: (transferId: string) => void;
  disabled: boolean;
}) {
  const isDebtor = transfer.fromMemberId === trip.myMemberId;
  const isCreditor = transfer.toMemberId === trip.myMemberId;
  const isAdmin = trip.myRole === 'ADMIN';
  const canMarkPaid =
    trip.status === 'ACTIVE' &&
    transfer.status === 'PENDING' &&
    (isDebtor || (isAdmin && transfer.fromStatus === 'GHOST'));
  const canConfirm =
    trip.status === 'ACTIVE' &&
    transfer.status !== 'CONFIRMED' &&
    (isCreditor || (isAdmin && transfer.toStatus === 'GHOST'));

  const statusBadge =
    transfer.status === 'CONFIRMED' ? (
      <Badge variant="positive">Confirmado</Badge>
    ) : transfer.status === 'MARKED_PAID_BY_DEBTOR' ? (
      <Badge variant="warning">Enviado</Badge>
    ) : (
      <Badge variant="outline">Pendiente</Badge>
    );

  return (
    <Card className="space-y-3 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
          <span className="truncate">{transfer.fromName}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{transfer.toName}</span>
        </div>
        <div className="flex items-center gap-2">
          {statusBadge}
          <span className="text-sm font-semibold tabular-nums">
            {formatMoney(transfer.amount, transfer.currency)}
          </span>
        </div>
      </div>

      {transfer.toStatus === 'ACTIVE' && transfer.toPaymentDetails && transfer.status !== 'CONFIRMED' && (
        <div className="rounded-lg border border-border bg-secondary/50 p-2.5 text-xs">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              {transfer.toPaymentEmoji ? `${transfer.toPaymentEmoji} ` : ''}
              {transfer.toPaymentTitle || 'Datos de cobro'}
            </span>
            <CopyButton
              value={transfer.toPaymentDetails}
              label="Copiar"
              size="sm"
              className="h-6 px-2 text-[11px]"
              toastMessage="Datos copiados"
            />
          </div>
          <pre className="whitespace-pre-wrap break-words font-sans leading-relaxed text-muted-foreground">
            {transfer.toPaymentDetails}
          </pre>
        </div>
      )}

      {transfer.notes && (
        <p className="text-xs text-muted-foreground">{transfer.notes}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          {transfer.confirmedAt
            ? `Confirmado ${formatDateTimeAR(transfer.confirmedAt)}`
            : transfer.markedPaidAt
              ? `Marcado ${formatDateTimeAR(transfer.markedPaidAt)}`
              : formatDateTimeAR(transfer.createdAt)}
        </span>

        <div className="flex items-center gap-1.5">
          {canMarkPaid && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => onMarkPaid(transfer.id)}
              disabled={disabled}
            >
              <Send className="h-3 w-3" />
              Ya transferí
            </Button>
          )}
          {canConfirm && (
            <Button
              type="button"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => onConfirm(transfer.id)}
              disabled={disabled}
            >
              <Check className="h-3 w-3" />
              Confirmar recibido
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

export function SettlementsTab({ trip }: { trip: TripDetailDTO }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [viewMode, setViewMode] = useState<'list' | 'graph'>('list');
  const [historyOpen, setHistoryOpen] = useState(false);

  // Direct payment dialog
  const [payOpen, setPayOpen] = useState(false);
  const [payFrom, setPayFrom] = useState(trip.myMemberId);
  const [payTo, setPayTo] = useState(
    trip.members.find((m) => m.id !== trip.myMemberId)?.id ?? trip.myMemberId
  );
  const [payAmount, setPayAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Partial/final settlement dialog (ADMIN)
  const [consolidateOpen, setConsolidateOpen] = useState(false);
  const [settleType, setSettleType] = useState<'PARTIAL' | 'FINAL'>('PARTIAL');
  const [settleCurrency, setSettleCurrency] = useState(trip.baseCurrency);
  const [settleFxRate, setSettleFxRate] = useState('1');
  const [sendEmail, setSendEmail] = useState(true);

  const openSettlements = trip.settlements.filter((s) => s.status === 'OPEN');
  const completedSettlements = trip.settlements.filter(
    (s) => s.status === 'COMPLETED'
  );

  const handleMarkPaid = (transferId: string) => {
    startTransition(async () => {
      const res = await markTransferPaidAction(trip.id, transferId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Transferencia marcada como enviada');
      router.refresh();
    });
  };

  const handleConfirm = (transferId: string) => {
    startTransition(async () => {
      const res = await confirmTransferReceivedAction(trip.id, transferId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Recepción confirmada');
      router.refresh();
    });
  };

  const handleDirectPay = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(payAmount.replace(',', '.'));
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error('Ingresá un monto mayor a 0');
      return;
    }
    if (payFrom === payTo) {
      toast.error('Elegí dos personas distintas');
      return;
    }

    startTransition(async () => {
      const res = await recordDirectPaymentAction(trip.id, {
        fromMemberId: payFrom,
        toMemberId: payTo,
        amount: amountNum,
        currency: trip.baseCurrency,
        notes: payNotes.trim() || null
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Pago registrado');
      setPayOpen(false);
      setPayAmount('');
      setPayNotes('');
      router.refresh();
    });
  };

  const handleCreateSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    const fx =
      settleCurrency === trip.baseCurrency
        ? 1
        : Number(settleFxRate.replace(',', '.'));
    if (!Number.isFinite(fx) || fx <= 0) {
      toast.error('Cotización inválida');
      return;
    }

    startTransition(async () => {
      const res = await createSettlementAction(trip.id, {
        type: settleType,
        currency: settleCurrency,
        fxRateFromBase: fx,
        sendEmails: sendEmail
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Consolidación creada');
      setConsolidateOpen(false);
      router.refresh();
    });
  };

  const beforeCount = trip.openBeforeEdges.length;
  const afterCount = trip.openAfterEdges.length;

  return (
    <div className="space-y-6">
      {/* Actions */}
      {trip.status === 'ACTIVE' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPayOpen(true)}>
              <Plus className="h-4 w-4" />
              Registrar pago
            </Button>
            {trip.myRole === 'ADMIN' && trip.unconsolidatedExpenseCount > 0 && (
              <Button size="sm" onClick={() => setConsolidateOpen(true)}>
                Consolidar gastos
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Open simplified preview */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold">Saldos abiertos</h2>
            {(beforeCount > 0 || afterCount > 0) && (
              <p className="text-xs text-muted-foreground tabular-nums">
                Antes: {beforeCount} {beforeCount === 1 ? 'transferencia' : 'transferencias'} → Después: {afterCount}
              </p>
            )}
          </div>

          <div className="inline-flex rounded-lg bg-secondary p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === 'list'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Lista
            </button>
            <button
              type="button"
              onClick={() => setViewMode('graph')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === 'graph'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              Grafo
            </button>
          </div>
        </div>

        {viewMode === 'graph' ? (
          <SettlementGraph edges={trip.openAfterEdges} currency={trip.baseCurrency} />
        ) : trip.openAfterEdges.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            No hay deudas abiertas
          </Card>
        ) : (
          <div className="space-y-2">
            {trip.openAfterEdges.map((edge, idx) => (
              <Card
                key={`${edge.fromMemberId}-${edge.toMemberId}-${idx}`}
                className="flex items-center justify-between gap-3 p-3.5"
              >
                <div className="flex min-w-0 items-center gap-1.5 text-sm">
                  <span className="truncate font-medium">{edge.fromName}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">{edge.toName}</span>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {formatMoney(edge.amountBase, trip.baseCurrency)}
                </span>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Open settlements transfers */}
      {openSettlements.map((s) => (
        <section key={s.id} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{s.label}</h2>
            <Badge variant="warning">{s.currency}</Badge>
          </div>
          <div className="space-y-2">
            {s.transfers.map((t) => (
              <TransferRow
                key={t.id}
                transfer={t}
                trip={trip}
                onMarkPaid={handleMarkPaid}
                onConfirm={handleConfirm}
                disabled={isPending}
              />
            ))}
          </div>
        </section>
      ))}

      {/* Direct transfers */}
      {trip.directTransfers.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold">Pagos directos</h2>
          <div className="space-y-2">
            {trip.directTransfers.map((t) => (
              <TransferRow
                key={t.id}
                transfer={t}
                trip={trip}
                onMarkPaid={handleMarkPaid}
                onConfirm={handleConfirm}
                disabled={isPending}
              />
            ))}
          </div>
        </section>
      )}

      {/* Historical completed settlements */}
      {completedSettlements.length > 0 && (
        <section className="space-y-2.5">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            {historyOpen ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            <span>Historial</span>
            <span className="text-xs tabular-nums">
              ({completedSettlements.length})
            </span>
          </button>

          {historyOpen && (
            <div className="space-y-4">
              {completedSettlements.map((s) => (
                <div key={s.id} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{s.label}</span>
                    <span className="tabular-nums">
                      {s.expenseCount} gastos · {s.currency}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {s.transfers.map((t) => (
                      <TransferRow
                        key={t.id}
                        transfer={t}
                        trip={trip}
                        onMarkPaid={handleMarkPaid}
                        onConfirm={handleConfirm}
                        disabled={isPending}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Direct payment dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Registrar pago</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDirectPay} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>De</Label>
                <select
                  value={payFrom}
                  onChange={(e) => setPayFrom(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  {trip.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Para</Label>
                <select
                  value={payTo}
                  onChange={(e) => setPayTo(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  {trip.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Monto ({trip.baseCurrency})</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="0"
                className="tabular-nums"
                required
              />
            </div>

            <div className="space-y-1">
              <Label>Nota (opcional)</Label>
              <Textarea
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                rows={2}
                maxLength={300}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Guardando...' : 'Registrar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Partial settlement dialog */}
      <Dialog open={consolidateOpen} onOpenChange={setConsolidateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Consolidar gastos</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSettlement} className="space-y-3.5">
            <div className="space-y-1">
              <Label>Tipo</Label>
              <select
                value={settleType}
                onChange={(e) =>
                  setSettleType(e.target.value as 'PARTIAL' | 'FINAL')
                }
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
              >
                <option value="PARTIAL">Consolidación parcial</option>
                <option value="FINAL">Liquidación final</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label>Moneda de pago</Label>
              <select
                value={settleCurrency}
                onChange={(e) => {
                  const next = e.target.value;
                  setSettleCurrency(next);
                  if (next === trip.baseCurrency) {
                    setSettleFxRate('1');
                  } else if (trip.fixedFxRates[next]) {
                    setSettleFxRate(String(1 / trip.fixedFxRates[next]));
                  } else {
                    setSettleFxRate('1');
                  }
                }}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
              >
                {trip.allowedCurrencies.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>

            {settleCurrency !== trip.baseCurrency && (
              <div className="space-y-1">
                <Label>
                  Tipo de cambio (1 {trip.baseCurrency} en {settleCurrency})
                </Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={settleFxRate}
                  onChange={(e) => setSettleFxRate(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
                className="rounded border-input text-primary focus:ring-ring"
              />
              Enviar resumen por email
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConsolidateOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Consolidando...' : 'Crear consolidación'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

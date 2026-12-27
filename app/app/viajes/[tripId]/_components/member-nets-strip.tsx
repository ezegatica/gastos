'use client';

import { useMemo, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { UserAvatar } from '@/components/user-avatar';
import type { MemberNetRow, TripStatus } from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';

export function MemberNetsStrip({
  nets,
  baseCurrency,
  tripStatus
}: {
  nets: MemberNetRow[];
  baseCurrency: string;
  tripStatus: TripStatus;
}) {
  const [selected, setSelected] = useState<MemberNetRow | null>(null);

  const sorted = useMemo(
    () =>
      [...nets].sort(
        (a, b) => a.netBase - b.netBase || a.displayName.localeCompare(b.displayName)
      ),
    [nets]
  );

  const suggestedPayerId =
    tripStatus === 'ACTIVE' && sorted[0] && sorted[0].netBase < -0.004
      ? sorted[0].memberId
      : null;

  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <div className="flex items-start gap-3">
          {sorted.map((member) => {
            const isSuggested = member.memberId === suggestedPayerId;
            const positive = member.netBase > 0.004;
            const negative = member.netBase < -0.004;

            return (
              <button
                key={member.memberId}
                type="button"
                onClick={() => setSelected(member)}
                className={cn(
                  'group flex w-[76px] shrink-0 flex-col items-center gap-1 rounded-xl border p-2 text-center transition-colors',
                  isSuggested
                    ? 'border-primary/40 bg-accent/50'
                    : 'border-transparent hover:border-border hover:bg-card'
                )}
              >
                <div className="relative">
                  <UserAvatar
                    name={member.displayName}
                    avatarUrl={member.avatarUrl}
                    size="md"
                    className={cn(
                      isSuggested && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                    )}
                  />
                </div>
                <span className="w-full truncate text-xs font-medium leading-tight">
                  {member.displayName.split(' ')[0]}
                </span>
                <span
                  className={cn(
                    'text-[11px] font-semibold leading-none tabular-nums',
                    positive && 'text-positive',
                    negative && 'text-negative',
                    !positive && !negative && 'text-muted-foreground'
                  )}
                >
                  {formatMoney(member.netBase, baseCurrency, {
                    signed: true,
                    decimals: 0
                  })}
                </span>
                {isSuggested && (
                  <span className="mt-0.5 whitespace-nowrap rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-medium leading-none text-primary-foreground">
                    Le toca pagar
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-sm">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <UserAvatar
                    name={selected.displayName}
                    avatarUrl={selected.avatarUrl}
                    size="md"
                  />
                  <div className="min-w-0">
                    <DialogTitle className="truncate">
                      {selected.displayName}
                    </DialogTitle>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {selected.status === 'PENDING_INVITE' && (
                        <Badge variant="warning">Pendiente</Badge>
                      )}
                      {selected.status === 'GHOST' && (
                        <Badge variant="secondary">Sin cuenta</Badge>
                      )}
                      <span
                        className={cn(
                          'text-xs font-semibold tabular-nums',
                          selected.netBase > 0.004 && 'text-positive',
                          selected.netBase < -0.004 && 'text-negative',
                          Math.abs(selected.netBase) <= 0.004 && 'text-muted-foreground'
                        )}
                      >
                        {formatMoney(selected.netBase, baseCurrency, { signed: true })}
                      </span>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-2.5 text-sm">
                <div className="rounded-lg bg-secondary/70 p-3">
                  <p className="text-xs text-muted-foreground">Pagó</p>
                  <p className="mt-0.5 font-semibold tabular-nums">
                    {formatMoney(selected.paidBase, baseCurrency)}
                  </p>
                </div>
                <div className="rounded-lg bg-secondary/70 p-3">
                  <p className="text-xs text-muted-foreground">Consumió</p>
                  <p className="mt-0.5 font-semibold tabular-nums">
                    {formatMoney(selected.consumedBase, baseCurrency)}
                  </p>
                </div>
                <div className="rounded-lg bg-secondary/70 p-3">
                  <p className="text-xs text-muted-foreground">Pagos hechos</p>
                  <p className="mt-0.5 font-semibold tabular-nums">
                    {formatMoney(selected.transfersOutBase, baseCurrency)}
                  </p>
                </div>
                <div className="rounded-lg bg-secondary/70 p-3">
                  <p className="text-xs text-muted-foreground">Pagos recibidos</p>
                  <p className="mt-0.5 font-semibold tabular-nums">
                    {formatMoney(selected.transfersInBase, baseCurrency)}
                  </p>
                </div>
              </div>

              {selected.status === 'ACTIVE' && selected.effectivePaymentDetails && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-foreground">
                        {selected.effectivePaymentEmoji
                          ? `${selected.effectivePaymentEmoji} `
                          : ''}
                        {selected.effectivePaymentTitle || 'Datos de cobro'}
                      </p>
                      <CopyButton
                        value={selected.effectivePaymentDetails}
                        label="Copiar"
                        toastMessage="Datos de cobro copiados"
                      />
                    </div>
                    <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-secondary/50 p-3 font-sans text-xs leading-relaxed">
                      {selected.effectivePaymentDetails}
                    </pre>
                  </div>
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

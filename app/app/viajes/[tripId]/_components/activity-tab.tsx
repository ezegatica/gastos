'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import type { SerializedAuditLog } from '@/lib/types';
import { formatDateTimeAR } from '@/lib/utils';

export function ActivityTab({ logs }: { logs: SerializedAuditLog[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (logs.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        Sin actividad registrada
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      {logs.map((log) => {
        const hasDiff = Boolean(log.diffJson && Object.keys(log.diffJson).length > 0);
        const isOpen = expandedId === log.id;

        return (
          <Card key={log.id} className="p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium leading-snug">{log.summary}</p>
                <p className="text-xs text-muted-foreground">
                  {log.actorName} ·{' '}
                  <span className="tabular-nums">
                    {formatDateTimeAR(log.createdAt)}
                  </span>
                </p>
              </div>
              {hasDiff && (
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : log.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  Detalle
                </button>
              )}
            </div>

            {isOpen && log.diffJson && (
              <pre className="mt-2.5 overflow-x-auto rounded-lg bg-secondary/60 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                {JSON.stringify(log.diffJson, null, 2)}
              </pre>
            )}
          </Card>
        );
      })}
    </div>
  );
}

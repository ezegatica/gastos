'use client';

import { ArrowRight } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

const SAMPLE_NETS = [
  { name: 'Eze', initials: 'EZ', net: '-$42.500', positive: false, next: true },
  { name: 'Sofi', initials: 'SO', net: '-$18.000', positive: false, next: false },
  { name: 'Lucho', initials: 'LU', net: '+$12.500', positive: true, next: false },
  { name: 'Mili', initials: 'MI', net: '+$48.000', positive: true, next: false }
];

const SAMPLE_EXPENSES = [
  {
    label: 'Cabaña',
    meta: 'Mili · ARS $160.000',
    tag: 'Pre-viaje',
    split: 'Iguales'
  },
  {
    label: 'Alquiler auto',
    meta: 'Lucho · USD $85',
    tag: 'ARS $106.250',
    split: 'Iguales'
  },
  {
    label: 'Cena centro',
    meta: 'Sofi · EUR €42',
    tag: 'ARS $58.800',
    split: 'Exacto'
  }
];

export function LandingPreview() {
  return (
    <Card className="overflow-hidden border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <p className="text-sm font-semibold">Bariloche</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            12 ene – 18 ene · ARS
          </p>
        </div>
        <Badge variant="positive">En curso</Badge>
      </div>

      <div className="p-4">
        <Tabs defaultValue="saldos" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="saldos">Saldos</TabsTrigger>
            <TabsTrigger value="simplificar">Simplificar</TabsTrigger>
          </TabsList>

          <TabsContent value="saldos" className="mt-4 space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center">
              {SAMPLE_NETS.map((m) => (
                <div
                  key={m.name}
                  className="flex flex-col items-center gap-1"
                >
                  <div
                    className={cn(
                      'flex h-11 w-11 items-center justify-center rounded-full border text-xs font-semibold',
                      m.next
                        ? 'border-negative bg-negative/10 text-negative'
                        : m.positive
                          ? 'border-positive/40 bg-positive/10 text-positive'
                          : 'border-border bg-secondary text-foreground'
                    )}
                  >
                    {m.initials}
                  </div>
                  <span className="text-xs font-medium">{m.name}</span>
                  <span
                    className={cn(
                      'text-[11px] font-medium tabular-nums',
                      m.positive ? 'text-positive' : 'text-negative'
                    )}
                  >
                    {m.net}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs text-foreground">
              Próximo sugerido para pagar: <span className="font-semibold">Eze</span>
            </div>

            <div className="divide-y divide-border rounded-lg border border-border">
              {SAMPLE_EXPENSES.map((exp) => (
                <div
                  key={exp.label}
                  className="flex items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{exp.label}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {exp.meta}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="text-xs font-medium tabular-nums">
                      {exp.tag}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {exp.split}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="simplificar" className="mt-4 space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                7 deudas cruzadas
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                3 transferencias
              </span>
            </div>

            <div className="rounded-lg border border-border bg-background p-2">
              <svg
                viewBox="0 0 320 140"
                className="h-auto w-full"
                role="img"
                aria-label="Diagrama de transferencias simplificadas entre Eze, Sofi, Lucho y Mili"
              >
                <defs>
                  <marker
                    id="landing-arrow"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0 L7,3.5 L0,7 z" className="fill-primary" />
                  </marker>
                </defs>

                {/* Eze -> Mili */}
                <line
                  x1="78"
                  y1="34"
                  x2="236"
                  y2="34"
                  className="stroke-primary"
                  strokeWidth="1.5"
                  markerEnd="url(#landing-arrow)"
                />
                <text
                  x="160"
                  y="25"
                  textAnchor="middle"
                  className="fill-foreground text-[10px] font-medium tabular-nums"
                >
                  $42.500
                </text>

                {/* Sofi -> Mili */}
                <line
                  x1="78"
                  y1="96"
                  x2="238"
                  y2="46"
                  className="stroke-primary"
                  strokeWidth="1.5"
                  markerEnd="url(#landing-arrow)"
                />
                <text
                  x="156"
                  y="64"
                  textAnchor="middle"
                  className="fill-foreground text-[10px] font-medium tabular-nums"
                >
                  $5.500
                </text>

                {/* Sofi -> Lucho */}
                <line
                  x1="78"
                  y1="106"
                  x2="236"
                  y2="106"
                  className="stroke-primary"
                  strokeWidth="1.5"
                  markerEnd="url(#landing-arrow)"
                />
                <text
                  x="160"
                  y="124"
                  textAnchor="middle"
                  className="fill-foreground text-[10px] font-medium tabular-nums"
                >
                  $12.500
                </text>

                {/* Nodes */}
                {[
                  { x: 52, y: 34, label: 'Eze', neg: true },
                  { x: 52, y: 106, label: 'Sofi', neg: true },
                  { x: 268, y: 34, label: 'Mili', neg: false },
                  { x: 268, y: 106, label: 'Lucho', neg: false }
                ].map((n) => (
                  <g key={n.label}>
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r="20"
                      className={
                        n.neg
                          ? 'fill-card stroke-negative'
                          : 'fill-card stroke-positive'
                      }
                      strokeWidth="1.5"
                    />
                    <text
                      x={n.x}
                      y={n.y + 3.5}
                      textAnchor="middle"
                      className="fill-foreground text-[10px] font-semibold"
                    >
                      {n.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-medium">Datos de cobro de Mili</p>
                <p className="truncate font-mono text-xs text-muted-foreground">
                  mili.viajes.mp
                </p>
              </div>
              <CopyButton
                value="mili.viajes.mp"
                label="Copiar"
                variant="outline"
                size="sm"
              />
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </Card>
  );
}

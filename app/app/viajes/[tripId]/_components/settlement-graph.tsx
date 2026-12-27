'use client';

import type { DebtEdge } from '@/lib/types';
import { formatMoney } from '@/lib/utils';

export function SettlementGraph({
  edges,
  currency
}: {
  edges: DebtEdge[];
  currency: string;
}) {
  if (edges.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
        Todo saldado
      </div>
    );
  }

  const nodeMap = new Map<string, string>();
  for (const e of edges) {
    if (!nodeMap.has(e.fromMemberId)) nodeMap.set(e.fromMemberId, e.fromName);
    if (!nodeMap.has(e.toMemberId)) nodeMap.set(e.toMemberId, e.toName);
  }

  const nodes = Array.from(nodeMap.entries()).map(([id, name]) => ({ id, name }));
  const width = 460;
  const height = 280;
  const cx = width / 2;
  const cy = height / 2;
  const radius = nodes.length <= 2 ? 120 : 96;
  const nodeR = 26;

  const positions = new Map<string, { x: number; y: number }>();
  nodes.forEach((node, idx) => {
    const angle =
      nodes.length === 2
        ? idx === 0
          ? Math.PI
          : 0
        : -Math.PI / 2 + (idx * 2 * Math.PI) / nodes.length;
    positions.set(node.id, {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle)
    });
  });

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card p-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Grafo de transferencias"
      >
        <defs>
          <marker
            id="gastos-arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#4B5842" />
          </marker>
        </defs>

        {edges.map((edge, idx) => {
          const from = positions.get(edge.fromMemberId);
          const to = positions.get(edge.toMemberId);
          if (!from || !to) return null;

          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ux = dx / dist;
          const uy = dy / dist;

          const startX = from.x + ux * (nodeR + 3);
          const startY = from.y + uy * (nodeR + 3);
          const endX = to.x - ux * (nodeR + 8);
          const endY = to.y - uy * (nodeR + 8);

          // Gentle perpendicular offset so bidirectional edges never overlap
          const hasReverse = edges.some(
            (other) =>
              other.fromMemberId === edge.toMemberId &&
              other.toMemberId === edge.fromMemberId
          );
          const nx = -uy;
          const ny = ux;
          const curveOffset = hasReverse ? 22 : 0;
          const midX = (startX + endX) / 2 + nx * curveOffset;
          const midY = (startY + endY) / 2 + ny * curveOffset;

          const d = hasReverse
            ? `M ${startX} ${startY} Q ${midX} ${midY} ${endX} ${endY}`
            : `M ${startX} ${startY} L ${endX} ${endY}`;

          const labelX = hasReverse ? midX : (startX + endX) / 2;
          const labelY = hasReverse ? midY : (startY + endY) / 2;
          const labelText = formatMoney(edge.amountBase, currency, {
            decimals: 0
          });
          const labelWidth = Math.max(48, labelText.length * 6.5 + 10);

          return (
            <g key={`${edge.fromMemberId}-${edge.toMemberId}-${idx}`}>
              <path
                d={d}
                fill="none"
                stroke="#4B5842"
                strokeOpacity="0.65"
                strokeWidth="1.5"
                markerEnd="url(#gastos-arrow)"
              />
              <rect
                x={labelX - labelWidth / 2}
                y={labelY - 10}
                width={labelWidth}
                height={20}
                rx={6}
                className="fill-card stroke-border"
                strokeWidth="1"
              />
              <text
                x={labelX}
                y={labelY + 3.5}
                textAnchor="middle"
                className="fill-foreground text-[10px] font-semibold tabular-nums"
              >
                {labelText}
              </text>
            </g>
          );
        })}

        {nodes.map((node) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const shortName = node.name.split(' ')[0].slice(0, 10);
          const initials = node.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() ?? '')
            .join('');

          return (
            <g key={node.id}>
              <circle
                cx={pos.x}
                cy={pos.y}
                r={nodeR}
                className="fill-secondary stroke-primary/60"
                strokeWidth="1.5"
              />
              <text
                x={pos.x}
                y={pos.y + 4}
                textAnchor="middle"
                className="fill-foreground text-xs font-semibold"
              >
                {initials}
              </text>
              <text
                x={pos.x}
                y={pos.y + nodeR + 13}
                textAnchor="middle"
                className="fill-muted-foreground text-[10px] font-medium"
              >
                {shortName}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

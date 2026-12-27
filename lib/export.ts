import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateShort, formatDateTimeAR, formatMoney } from './utils';
import type { TripDetailDTO } from './types';

/**
 * Neutralizes spreadsheet formula injection on user-supplied text cells
 * (leading =, +, -, @, tab, or CR) while leaving numeric values untouched.
 */
export function sanitizeSpreadsheetText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';

  const str = sanitizeSpreadsheetText(String(value));
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getSettlementLabelMap(detail: TripDetailDTO): Map<string, string> {
  const map = new Map<string, string>();
  for (const s of detail.settlements) {
    map.set(s.id, s.label);
  }
  return map;
}

const SPLIT_TYPE_LABELS: Record<string, string> = {
  EQUAL: 'Partes iguales',
  EXACT: 'Monto exacto',
  PERCENT: 'Porcentaje',
  SHARES: 'Partes / Shares',
  FULL_FOR_OTHER: 'Total para otro'
};

const TRANSFER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendiente',
  MARKED_PAID_BY_DEBTOR: 'Pagado (falta confirmar)',
  CONFIRMED: 'Confirmado'
};

function aggregateByCategory(detail: TripDetailDTO) {
  const map = new Map<string, { name: string; count: number; totalBase: number }>();
  for (const e of detail.expenses) {
    const key = e.categoryName ?? 'Sin categoría';
    const current = map.get(key) ?? { name: key, count: 0, totalBase: 0 };
    current.count += 1;
    current.totalBase = Math.round((current.totalBase + e.baseAmount) * 100) / 100;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => b.totalBase - a.totalBase);
}

/**
 * Generates UTF-8 CSV with BOM for proper Excel accent rendering.
 */
export function generateTripCsv(detail: TripDetailDTO): string {
  const settlementLabels = getSettlementLabelMap(detail);
  const headers = [
    'Fecha gasto',
    'Fecha creación',
    'Pre-viaje',
    'Título',
    'Categoría',
    'Pagadores',
    'Monto',
    'Moneda',
    'Cotización',
    `Monto (${detail.baseCurrency})`,
    'División',
    'Lugar',
    'Comentario',
    'Tramo'
  ];

  const rows = detail.expenses.map((e) => [
    e.occurredAt.slice(0, 10),
    formatDateTimeAR(e.createdAt),
    e.isPreTrip ? 'Sí' : 'No',
    e.title ?? '',
    e.categoryName ?? 'Sin categoría',
    e.payers.map((p) => `${p.displayName} (${p.amount})`).join('; '),
    e.amount,
    e.currency,
    e.fxRateToBase,
    e.baseAmount,
    SPLIT_TYPE_LABELS[e.splitType] ?? e.splitType,
    e.location ?? '',
    e.notes ?? '',
    e.settlementId ? (settlementLabels.get(e.settlementId) ?? 'Tramo') : 'Abierto'
  ]);

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(','))
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generates a 4-sheet XLSX workbook using ExcelJS.
 */
export async function generateTripXlsx(detail: TripDetailDTO): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Gastos';
  workbook.created = new Date();

  const settlementLabels = getSettlementLabelMap(detail);
  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF4B5842' }
  };
  const headerFont: Partial<ExcelJS.Font> = {
    color: { argb: 'FFFFFFFF' },
    bold: true
  };

  const styleHeader = (sheet: ExcelJS.Worksheet) => {
    const row = sheet.getRow(1);
    row.eachCell((cell) => {
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { vertical: 'middle' };
    });
    row.height = 22;
  };

  // Sheet 1: Gastos
  const wsGastos = workbook.addWorksheet('Gastos');
  wsGastos.columns = [
    { header: 'Fecha gasto', key: 'occurredAt', width: 13 },
    { header: 'Fecha creación', key: 'createdAt', width: 16 },
    { header: 'Pre-viaje', key: 'isPreTrip', width: 10 },
    { header: 'Título', key: 'title', width: 28 },
    { header: 'Categoría', key: 'category', width: 16 },
    { header: 'Pagadores', key: 'payers', width: 28 },
    { header: 'Monto', key: 'amount', width: 14 },
    { header: 'Moneda', key: 'currency', width: 9 },
    { header: 'Cotización', key: 'fxRate', width: 14 },
    { header: `Monto (${detail.baseCurrency})`, key: 'baseAmount', width: 16 },
    { header: 'División', key: 'splitType', width: 18 },
    { header: 'Lugar', key: 'location', width: 20 },
    { header: 'Comentario', key: 'notes', width: 28 },
    { header: 'Tramo', key: 'settlement', width: 18 }
  ];
  for (const e of detail.expenses) {
    wsGastos.addRow({
      occurredAt: e.occurredAt.slice(0, 10),
      createdAt: formatDateTimeAR(e.createdAt),
      isPreTrip: e.isPreTrip ? 'Sí' : 'No',
      title: sanitizeSpreadsheetText(e.title ?? ''),
      category: sanitizeSpreadsheetText(e.categoryName ?? 'Sin categoría'),
      payers: sanitizeSpreadsheetText(
        e.payers.map((p) => `${p.displayName} (${p.amount})`).join('; ')
      ),
      amount: e.amount,
      currency: sanitizeSpreadsheetText(e.currency),
      fxRate: e.fxRateToBase,
      baseAmount: e.baseAmount,
      splitType: SPLIT_TYPE_LABELS[e.splitType] ?? e.splitType,
      location: sanitizeSpreadsheetText(e.location ?? ''),
      notes: sanitizeSpreadsheetText(e.notes ?? ''),
      settlement: sanitizeSpreadsheetText(
        e.settlementId ? (settlementLabels.get(e.settlementId) ?? 'Tramo') : 'Abierto'
      )
    });
  }
  styleHeader(wsGastos);

  // Sheet 2: Saldos Netos
  const wsNetos = workbook.addWorksheet('Saldos Netos');
  wsNetos.columns = [
    { header: 'Participante', key: 'name', width: 24 },
    { header: 'Estado', key: 'status', width: 14 },
    { header: `Pagado (${detail.baseCurrency})`, key: 'paid', width: 16 },
    { header: `Consumido (${detail.baseCurrency})`, key: 'consumed', width: 16 },
    { header: `Pagos enviados`, key: 'out', width: 16 },
    { header: `Pagos recibidos`, key: 'in', width: 16 },
    { header: `Saldo neto (${detail.baseCurrency})`, key: 'net', width: 18 }
  ];
  for (const n of detail.totalNets) {
    wsNetos.addRow({
      name: sanitizeSpreadsheetText(n.displayName),
      status: n.status === 'ACTIVE' ? 'Activo' : n.status === 'GHOST' ? 'Invitado' : 'Pendiente',
      paid: n.paidBase,
      consumed: n.consumedBase,
      out: n.transfersOutBase,
      in: n.transfersInBase,
      net: n.netBase
    });
  }
  styleHeader(wsNetos);

  // Sheet 3: Transferencias
  const wsTransfers = workbook.addWorksheet('Transferencias');
  wsTransfers.columns = [
    { header: 'Tramo', key: 'label', width: 20 },
    { header: 'De', key: 'from', width: 20 },
    { header: 'Para', key: 'to', width: 20 },
    { header: 'Monto', key: 'amount', width: 14 },
    { header: 'Moneda', key: 'currency', width: 9 },
    { header: `Monto (${detail.baseCurrency})`, key: 'baseAmount', width: 16 },
    { header: 'Estado', key: 'status', width: 24 },
    { header: 'Notas', key: 'notes', width: 24 }
  ];
  for (const t of detail.directTransfers) {
    wsTransfers.addRow({
      label: 'Pago directo',
      from: sanitizeSpreadsheetText(t.fromName),
      to: sanitizeSpreadsheetText(t.toName),
      amount: t.amount,
      currency: sanitizeSpreadsheetText(t.currency),
      baseAmount: t.baseAmount,
      status: TRANSFER_STATUS_LABELS[t.status] ?? t.status,
      notes: sanitizeSpreadsheetText(t.notes ?? '')
    });
  }
  for (const s of detail.settlements) {
    for (const t of s.transfers) {
      wsTransfers.addRow({
        label: sanitizeSpreadsheetText(s.label),
        from: sanitizeSpreadsheetText(t.fromName),
        to: sanitizeSpreadsheetText(t.toName),
        amount: t.amount,
        currency: sanitizeSpreadsheetText(t.currency),
        baseAmount: t.baseAmount,
        status: TRANSFER_STATUS_LABELS[t.status] ?? t.status,
        notes: sanitizeSpreadsheetText(t.notes ?? '')
      });
    }
  }
  styleHeader(wsTransfers);

  // Sheet 4: Por Categoría
  const wsCat = workbook.addWorksheet('Por Categoría');
  wsCat.columns = [
    { header: 'Categoría', key: 'name', width: 24 },
    { header: 'Cantidad de gastos', key: 'count', width: 18 },
    { header: `Total (${detail.baseCurrency})`, key: 'total', width: 18 },
    { header: '% del total', key: 'pct', width: 12 }
  ];
  const byCategory = aggregateByCategory(detail);
  const grandTotal = detail.totalSpentBase > 0 ? detail.totalSpentBase : 1;
  for (const c of byCategory) {
    wsCat.addRow({
      name: sanitizeSpreadsheetText(c.name),
      count: c.count,
      total: c.totalBase,
      pct: `${((c.totalBase / grandTotal) * 100).toFixed(1)}%`
    });
  }
  styleHeader(wsCat);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generates a clean WhatsApp-ready plain text summary.
 */
export function generateTripPlainText(detail: TripDetailDTO): string {
  const lines: string[] = [];
  lines.push(`*${detail.name}*`);
  lines.push(
    `${formatDateShort(detail.startDate)} – ${formatDateShort(detail.endDate)} · Base: ${detail.baseCurrency}`
  );
  lines.push(
    `Total gastado: ${formatMoney(detail.totalSpentBase, detail.baseCurrency)} (${detail.expenses.length} gastos)`
  );
  lines.push('');

  lines.push('*Saldos netos (total):*');
  const sortedNets = [...detail.totalNets].sort((a, b) => b.netBase - a.netBase);
  for (const n of sortedNets) {
    const label =
      Math.abs(n.netBase) < 0.005
        ? 'al día'
        : formatMoney(n.netBase, detail.baseCurrency, { signed: true });
    lines.push(`• ${n.displayName}: ${label}`);
  }

  const pendingTransfers = [
    ...detail.directTransfers,
    ...detail.settlements.flatMap((s) => s.transfers)
  ].filter((t) => t.status !== 'CONFIRMED');

  const paymentByMember = new Map(
    detail.members.map((m) => [m.id, m.effectivePaymentDetails])
  );

  if (pendingTransfers.length > 0) {
    lines.push('');
    lines.push('*Transferencias pendientes:*');
    for (const t of pendingTransfers) {
      lines.push(
        `• ${t.fromName} → ${t.toName}: ${formatMoney(t.amount, t.currency)}`
      );
      if (t.toPaymentDetails) {
        lines.push(`  Datos de cobro: ${t.toPaymentDetails}`);
      }
    }
  } else if (detail.openAfterEdges.length > 0) {
    lines.push('');
    lines.push('*Sugerencia para saldar gastos abiertos:*');
    for (const e of detail.openAfterEdges) {
      lines.push(
        `• ${e.fromName} → ${e.toName}: ${formatMoney(e.amountBase, detail.baseCurrency)}`
      );
      const pay = paymentByMember.get(e.toMemberId);
      if (pay) {
        lines.push(`  Datos de cobro: ${pay}`);
      }
    }
  } else {
    lines.push('');
    lines.push('✅ Todo saldado.');
  }

  return lines.join('\n');
}

/**
 * Generates a PDF report with sage header (#4B5842), summary, nets,
 * transfers with recipient payment details, and expenses table.
 */
export function generateTripPdf(detail: TripDetailDTO): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Sage header band
  doc.setFillColor(75, 88, 66); // #4B5842
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(detail.name, 14, 13);
  doc.setFontSize(10);
  doc.text(
    `${formatDateShort(detail.startDate)} - ${formatDateShort(detail.endDate)} · Moneda base: ${detail.baseCurrency} · Total: ${formatMoney(detail.totalSpentBase, detail.baseCurrency)}`,
    14,
    21
  );

  doc.setTextColor(30, 30, 30);
  let y = 36;

  // Saldos netos
  doc.setFontSize(12);
  doc.text('Saldos netos (total del viaje)', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [['Participante', 'Pagado', 'Consumido', 'Saldo neto']],
    body: detail.totalNets.map((n) => [
      n.displayName,
      formatMoney(n.paidBase, detail.baseCurrency),
      formatMoney(n.consumedBase, detail.baseCurrency),
      formatMoney(n.netBase, detail.baseCurrency, { signed: true })
    ]),
    headStyles: { fillColor: [75, 88, 66] },
    styles: { fontSize: 9 },
    margin: { left: 14, right: 14 }
  });

  y = ((doc as any).lastAutoTable?.finalY ?? y) + 10;

  // Transferencias pendientes / sugeridas
  const paymentByMember = new Map(
    detail.members.map((m) => [m.id, m.effectivePaymentDetails])
  );
  const pendingTransfers = [
    ...detail.directTransfers,
    ...detail.settlements.flatMap((s) => s.transfers)
  ].filter((t) => t.status !== 'CONFIRMED');

  const transferRows =
    pendingTransfers.length > 0
      ? pendingTransfers.map((t) => [
          t.fromName,
          t.toName,
          formatMoney(t.amount, t.currency),
          TRANSFER_STATUS_LABELS[t.status] ?? t.status,
          t.toPaymentDetails ?? '-'
        ])
      : detail.openAfterEdges.map((e) => [
          e.fromName,
          e.toName,
          formatMoney(e.amountBase, detail.baseCurrency),
          'Sugerida',
          paymentByMember.get(e.toMemberId) ?? '-'
        ]);

  if (transferRows.length > 0) {
    doc.setFontSize(12);
    doc.text('Transferencias y datos de cobro', 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [['De', 'Para', 'Monto', 'Estado', 'Datos de cobro']],
      body: transferRows,
      headStyles: { fillColor: [75, 88, 66] },
      styles: { fontSize: 8.5 },
      columnStyles: { 4: { cellWidth: 55 } },
      margin: { left: 14, right: 14 }
    });

    y = ((doc as any).lastAutoTable?.finalY ?? y) + 10;
  }

  // Gastos
  doc.setFontSize(12);
  doc.text(`Detalle de gastos (${detail.expenses.length})`, 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [['Fecha', 'Título', 'Categoría', 'Pagó', 'Original', `En ${detail.baseCurrency}`]],
    body: detail.expenses.map((e) => [
      e.occurredAt.slice(0, 10),
      e.title ?? e.categoryName ?? 'Gasto',
      e.categoryName ?? '-',
      e.payers.map((p) => p.displayName).join(', '),
      formatMoney(e.amount, e.currency),
      formatMoney(e.baseAmount, detail.baseCurrency)
    ]),
    headStyles: { fillColor: [75, 88, 66] },
    styles: { fontSize: 8 },
    margin: { left: 14, right: 14 }
  });

  return Buffer.from(doc.output('arraybuffer'));
}

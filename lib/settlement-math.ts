import type { DebtEdge, SplitType, TransferStatus } from './types';

export function toCents(amount: number): number {
  const scaled = amount * 100;
  const cents =
    scaled < 0 ? -Math.round(-scaled + 1e-9) : Math.round(scaled + 1e-9);
  return Object.is(cents, -0) ? 0 : cents;
}

export function fromCents(cents: number): number {
  const val = Math.round(cents) / 100;
  return Object.is(val, -0) ? 0 : val;
}

export interface SplitEntryInput {
  memberId: string;
  amount?: number;
  percentage?: number;
  shares?: number;
}

export interface ComputedSplit {
  memberId: string;
  amountCents: number;
  percentage: number | null;
  shares: number | null;
}

export interface PayerEntryInput {
  memberId: string;
  amount: number;
}

export interface ComputedPayer {
  memberId: string;
  amountCents: number;
}

export function allocateByWeights(
  totalCents: number,
  items: Array<{ id: string; weight: number }>
): Map<string, number> {
  const result = new Map<string, number>();
  if (items.length === 0) return result;

  const totalWeight = items.reduce((acc, item) => acc + item.weight, 0);
  if (totalWeight <= 0) {
    for (const item of items) result.set(item.id, 0);
    return result;
  }

  const withRemainders = items.map((item) => {
    const exact = (totalCents * item.weight) / totalWeight;
    const floored = Math.floor(exact);
    return {
      id: item.id,
      floored,
      fraction: exact - floored
    };
  });

  let assigned = 0;
  for (const r of withRemainders) {
    result.set(r.id, r.floored);
    assigned += r.floored;
  }

  const remainder = totalCents - assigned;
  if (remainder > 0) {
    const sorted = [...withRemainders].sort((a, b) => {
      const diff = b.fraction - a.fraction;
      if (Math.abs(diff) > 1e-12) return diff;
      return a.id.localeCompare(b.id);
    });
    for (let i = 0; i < remainder; i++) {
      const target = sorted[i % sorted.length];
      result.set(target.id, (result.get(target.id) ?? 0) + 1);
    }
  }

  return result;
}

export function computeExpenseSplits(params: {
  totalCents: number;
  splitType: SplitType;
  entries: SplitEntryInput[];
}):
  | { ok: true; splits: ComputedSplit[] }
  | { ok: false; error: string } {
  const { totalCents, splitType, entries } = params;

  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    return { ok: false, error: 'El monto total del gasto debe ser mayor a 0' };
  }

  if (!entries || entries.length === 0) {
    return { ok: false, error: 'Seleccioná al menos un participante' };
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.memberId) {
      return { ok: false, error: 'Participante inválido' };
    }
    if (seen.has(entry.memberId)) {
      return { ok: false, error: 'No puede haber participantes repetidos' };
    }
    seen.add(entry.memberId);
  }

  if (splitType === 'EQUAL') {
    const count = entries.length;
    const baseShare = Math.floor(totalCents / count);
    const remainder = totalCents - baseShare * count;

    // Deterministic remainder distribution sorted by memberId
    const sortedIds = [...entries]
      .map((e) => e.memberId)
      .sort((a, b) => a.localeCompare(b));
    const bonusSet = new Set(sortedIds.slice(0, remainder));

    const splits: ComputedSplit[] = entries.map((e) => ({
      memberId: e.memberId,
      amountCents: baseShare + (bonusSet.has(e.memberId) ? 1 : 0),
      percentage: null,
      shares: null
    }));

    return { ok: true, splits };
  }

  if (splitType === 'FULL_FOR_OTHER') {
    if (entries.length !== 1) {
      return {
        ok: false,
        error: 'En "Total para otra persona" se debe seleccionar exactamente 1 participante'
      };
    }
    return {
      ok: true,
      splits: [
        {
          memberId: entries[0].memberId,
          amountCents: totalCents,
          percentage: null,
          shares: null
        }
      ]
    };
  }

  if (splitType === 'EXACT') {
    const splits: ComputedSplit[] = [];
    let sum = 0;
    for (const entry of entries) {
      if (
        typeof entry.amount !== 'number' ||
        !Number.isFinite(entry.amount) ||
        entry.amount < 0
      ) {
        return {
          ok: false,
          error: 'Cada monto exacto debe ser un número mayor o igual a 0'
        };
      }
      const amountCents = toCents(entry.amount);
      sum += amountCents;
      splits.push({
        memberId: entry.memberId,
        amountCents,
        percentage: null,
        shares: null
      });
    }

    if (sum !== totalCents) {
      return {
        ok: false,
        error: `La suma de los montos (${fromCents(sum).toFixed(2)}) no coincide con el total (${fromCents(totalCents).toFixed(2)})`
      };
    }

    return { ok: true, splits };
  }

  if (splitType === 'PERCENT') {
    let totalPct = 0;
    for (const entry of entries) {
      if (
        typeof entry.percentage !== 'number' ||
        !Number.isFinite(entry.percentage) ||
        entry.percentage < 0
      ) {
        return {
          ok: false,
          error: 'Cada porcentaje debe ser un número mayor o igual a 0'
        };
      }
      totalPct += entry.percentage;
    }

    if (Math.abs(totalPct - 100) > 0.01) {
      return {
        ok: false,
        error: `Los porcentajes suman ${totalPct.toFixed(2)}% y deben sumar 100%`
      };
    }

    const allocated = allocateByWeights(
      totalCents,
      entries.map((e) => ({ id: e.memberId, weight: e.percentage ?? 0 }))
    );

    return {
      ok: true,
      splits: entries.map((e) => ({
        memberId: e.memberId,
        amountCents: allocated.get(e.memberId) ?? 0,
        percentage: e.percentage ?? 0,
        shares: null
      }))
    };
  }

  if (splitType === 'SHARES') {
    for (const entry of entries) {
      if (
        typeof entry.shares !== 'number' ||
        !Number.isFinite(entry.shares) ||
        entry.shares <= 0
      ) {
        return {
          ok: false,
          error: 'Cada cantidad de partes debe ser mayor a 0'
        };
      }
    }

    const allocated = allocateByWeights(
      totalCents,
      entries.map((e) => ({ id: e.memberId, weight: e.shares ?? 0 }))
    );

    return {
      ok: true,
      splits: entries.map((e) => ({
        memberId: e.memberId,
        amountCents: allocated.get(e.memberId) ?? 0,
        percentage: null,
        shares: e.shares ?? 0
      }))
    };
  }

  return { ok: false, error: 'Tipo de división inválido' };
}

export function computeExpensePayers(
  totalCents: number,
  payers: PayerEntryInput[]
):
  | { ok: true; payers: ComputedPayer[] }
  | { ok: false; error: string } {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    return { ok: false, error: 'El monto total del gasto debe ser mayor a 0' };
  }

  if (!payers || payers.length === 0) {
    return { ok: false, error: 'Indicá al menos una persona que pagó' };
  }

  const seen = new Set<string>();
  const computed: ComputedPayer[] = [];
  let sum = 0;

  for (const p of payers) {
    if (!p.memberId) {
      return { ok: false, error: 'Pagador inválido' };
    }
    if (seen.has(p.memberId)) {
      return { ok: false, error: 'No puede haber pagadores repetidos' };
    }
    seen.add(p.memberId);

    if (typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount <= 0) {
      return {
        ok: false,
        error: 'Cada pagador debe aportar un monto mayor a 0'
      };
    }

    const amountCents = toCents(p.amount);
    if (amountCents <= 0) {
      return {
        ok: false,
        error: 'Cada pagador debe aportar un monto mayor a 0'
      };
    }
    sum += amountCents;
    computed.push({ memberId: p.memberId, amountCents });
  }

  if (sum !== totalCents) {
    return {
      ok: false,
      error: `La suma de lo pagado (${fromCents(sum).toFixed(2)}) no coincide con el total (${fromCents(totalCents).toFixed(2)})`
    };
  }

  return { ok: true, payers: computed };
}

export interface NetMemberInput {
  memberId: string;
  displayName: string;
}

export interface NetExpenseInput {
  payers: Array<{ memberId: string; baseAmount: number }>;
  splits: Array<{ memberId: string; baseAmount: number }>;
}

export interface NetTransferInput {
  fromMemberId: string;
  toMemberId: string;
  baseAmount: number;
  status: TransferStatus;
}

export interface ComputedMemberNet {
  memberId: string;
  displayName: string;
  paidCents: number;
  consumedCents: number;
  transfersOutCents: number;
  transfersInCents: number;
  netCents: number;
}

/**
 * Computes net balances in exact integer cents.
 * Sign convention:
 *   net = paid - consumed + transfersOut - transfersIn
 * When debtor A (net -50) pays creditor B (net +50) an amount of 50:
 *   A.net = -50 + 50 = 0
 *   B.net = +50 - 50 = 0
 * Only CONFIRMED transfers affect net balances.
 */
export function computeMemberNets(
  members: NetMemberInput[],
  expenses: NetExpenseInput[],
  transfers: NetTransferInput[]
): ComputedMemberNet[] {
  const map = new Map<string, ComputedMemberNet>();
  for (const m of members) {
    map.set(m.memberId, {
      memberId: m.memberId,
      displayName: m.displayName,
      paidCents: 0,
      consumedCents: 0,
      transfersOutCents: 0,
      transfersInCents: 0,
      netCents: 0
    });
  }

  for (const exp of expenses) {
    for (const p of exp.payers) {
      const row = map.get(p.memberId);
      if (row) row.paidCents += toCents(p.baseAmount);
    }
    for (const s of exp.splits) {
      const row = map.get(s.memberId);
      if (row) row.consumedCents += toCents(s.baseAmount);
    }
  }

  for (const t of transfers) {
    if (t.status !== 'CONFIRMED') continue;
    const cents = toCents(t.baseAmount);
    const fromRow = map.get(t.fromMemberId);
    const toRow = map.get(t.toMemberId);
    if (fromRow) fromRow.transfersOutCents += cents;
    if (toRow) toRow.transfersInCents += cents;
  }

  const rows: ComputedMemberNet[] = [];
  for (const row of map.values()) {
    row.netCents =
      row.paidCents -
      row.consumedCents +
      row.transfersOutCents -
      row.transfersInCents;
    rows.push(row);
  }

  return rows;
}

/**
 * Aggregates raw bilateral debts across expenses before global simplification,
 * netting opposite directions between each pair of members for the
 * "antes vs. después" preview.
 */
export function computeBilateralEdges(
  expenses: NetExpenseInput[],
  memberNames: Record<string, string>
): DebtEdge[] {
  // Canonical pair key "a|b" with a < b; positive means a owes b, negative means b owes a.
  const pairBalances = new Map<string, number>();

  const addDebt = (fromId: string, toId: string, cents: number) => {
    if (fromId === toId || cents <= 0) return;
    if (fromId < toId) {
      const key = `${fromId}|${toId}`;
      pairBalances.set(key, (pairBalances.get(key) ?? 0) + cents);
    } else {
      const key = `${toId}|${fromId}`;
      pairBalances.set(key, (pairBalances.get(key) ?? 0) - cents);
    }
  };

  for (const exp of expenses) {
    const perMember = new Map<string, number>();
    for (const p of exp.payers) {
      perMember.set(p.memberId, (perMember.get(p.memberId) ?? 0) + toCents(p.baseAmount));
    }
    for (const s of exp.splits) {
      perMember.set(s.memberId, (perMember.get(s.memberId) ?? 0) - toCents(s.baseAmount));
    }

    const expNets = Array.from(perMember.entries())
      .filter(([, net]) => net !== 0)
      .map(([memberId, netCents]) => ({
        memberId,
        displayName: memberNames[memberId] ?? memberId,
        netCents
      }));

    // Pair within this single expense without cross-expense simplification
    const creditors = expNets
      .filter((n) => n.netCents > 0)
      .sort((a, b) => b.netCents - a.netCents || a.memberId.localeCompare(b.memberId));
    const debtors = expNets
      .filter((n) => n.netCents < 0)
      .map((n) => ({ ...n, owed: -n.netCents }))
      .sort((a, b) => b.owed - a.owed || a.memberId.localeCompare(b.memberId));

    let ci = 0;
    let di = 0;
    while (ci < creditors.length && di < debtors.length) {
      const c = creditors[ci];
      const d = debtors[di];
      const amount = Math.min(c.netCents, d.owed);
      addDebt(d.memberId, c.memberId, amount);
      c.netCents -= amount;
      d.owed -= amount;
      if (c.netCents === 0) ci++;
      if (d.owed === 0) di++;
    }
  }

  const edges: DebtEdge[] = [];
  for (const [key, cents] of pairBalances.entries()) {
    if (cents === 0) continue;
    const [a, b] = key.split('|');
    const fromMemberId = cents > 0 ? a : b;
    const toMemberId = cents > 0 ? b : a;
    edges.push({
      fromMemberId,
      fromName: memberNames[fromMemberId] ?? fromMemberId,
      toMemberId,
      toName: memberNames[toMemberId] ?? toMemberId,
      amountBase: fromCents(Math.abs(cents))
    });
  }

  return edges.sort(
    (a, b) =>
      b.amountBase - a.amountBase ||
      a.fromName.localeCompare(b.fromName) ||
      a.toName.localeCompare(b.toName)
  );
}

/**
 * Simplifies debts using exact-match pairing first, then greedy
 * max-creditor / max-debtor matching.
 * Guarantees exact cent conservation and strictly positive edges.
 */
export function simplifyDebts(
  nets: Array<{ memberId: string; displayName: string; netCents: number }>
): DebtEdge[] {
  const creditors = nets
    .filter((n) => n.netCents > 0)
    .map((n) => ({ memberId: n.memberId, displayName: n.displayName, amount: n.netCents }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const debtors = nets
    .filter((n) => n.netCents < 0)
    .map((n) => ({ memberId: n.memberId, displayName: n.displayName, amount: -n.netCents }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const edges: DebtEdge[] = [];

  // Phase 1: Exact-match pairing (reduces total transfer count)
  for (const debtor of debtors) {
    if (debtor.amount === 0) continue;
    const match = creditors.find((c) => c.amount === debtor.amount);
    if (match) {
      edges.push({
        fromMemberId: debtor.memberId,
        fromName: debtor.displayName,
        toMemberId: match.memberId,
        toName: match.displayName,
        amountBase: fromCents(debtor.amount)
      });
      debtor.amount = 0;
      match.amount = 0;
    }
  }

  // Phase 2: Greedy max-creditor / max-debtor matching
  while (true) {
    const activeCreditors = creditors
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
    const activeDebtors = debtors
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

    if (activeCreditors.length === 0 || activeDebtors.length === 0) break;

    const c = activeCreditors[0];
    const d = activeDebtors[0];
    const transfer = Math.min(c.amount, d.amount);
    if (transfer <= 0) break;

    edges.push({
      fromMemberId: d.memberId,
      fromName: d.displayName,
      toMemberId: c.memberId,
      toName: c.displayName,
      amountBase: fromCents(transfer)
    });

    c.amount -= transfer;
    d.amount -= transfer;
  }

  return edges;
}

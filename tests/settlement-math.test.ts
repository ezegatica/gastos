import { describe, expect, it } from 'vitest';
import {
  computeBilateralEdges,
  computeExpensePayers,
  computeExpenseSplits,
  computeMemberNets,
  fromCents,
  simplifyDebts,
  toCents
} from '../lib/settlement-math';

describe('settlement-math', () => {
  it('converts amounts to and from exact integer cents', () => {
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(1.005)).toBe(101);
    expect(toCents(-1.005)).toBe(-101);
    expect(fromCents(1999)).toBe(19.99);
    expect(fromCents(-0)).toBe(0);
  });

  it('handles all 5 split types with exact conservation', () => {
    // 1. EQUAL with remainder distribution (+1 cent deterministic by memberId)
    const eq = computeExpenseSplits({
      totalCents: 1000,
      splitType: 'EQUAL',
      entries: [{ memberId: 'c' }, { memberId: 'a' }, { memberId: 'b' }]
    });
    expect(eq.ok).toBe(true);
    if (eq.ok) {
      const sum = eq.splits.reduce((s, r) => s + r.amountCents, 0);
      expect(sum).toBe(1000);
      expect(eq.splits.find((r) => r.memberId === 'a')?.amountCents).toBe(334);
      expect(eq.splits.find((r) => r.memberId === 'b')?.amountCents).toBe(333);
      expect(eq.splits.find((r) => r.memberId === 'c')?.amountCents).toBe(333);
    }

    // 2. EXACT
    const exact = computeExpenseSplits({
      totalCents: 10000,
      splitType: 'EXACT',
      entries: [
        { memberId: 'a', amount: 60 },
        { memberId: 'b', amount: 40 }
      ]
    });
    expect(exact.ok).toBe(true);
    expect(
      computeExpenseSplits({
        totalCents: 10000,
        splitType: 'EXACT',
        entries: [
          { memberId: 'a', amount: 60 },
          { memberId: 'b', amount: 39.99 }
        ]
      }).ok
    ).toBe(false);

    // 3. PERCENT with rounding remainder
    const pct = computeExpenseSplits({
      totalCents: 1000,
      splitType: 'PERCENT',
      entries: [
        { memberId: 'a', percentage: 33.33 },
        { memberId: 'b', percentage: 33.33 },
        { memberId: 'c', percentage: 33.34 }
      ]
    });
    expect(pct.ok).toBe(true);
    if (pct.ok) {
      expect(pct.splits.reduce((s, r) => s + r.amountCents, 0)).toBe(1000);
    }
    expect(
      computeExpenseSplits({
        totalCents: 1000,
        splitType: 'PERCENT',
        entries: [
          { memberId: 'a', percentage: 50 },
          { memberId: 'b', percentage: 40 }
        ]
      }).ok
    ).toBe(false);

    // 4. SHARES
    const shares = computeExpenseSplits({
      totalCents: 1000,
      splitType: 'SHARES',
      entries: [
        { memberId: 'a', shares: 2 },
        { memberId: 'b', shares: 1 },
        { memberId: 'c', shares: 1 }
      ]
    });
    expect(shares.ok).toBe(true);
    if (shares.ok) {
      expect(shares.splits.find((r) => r.memberId === 'a')?.amountCents).toBe(500);
      expect(shares.splits.find((r) => r.memberId === 'b')?.amountCents).toBe(250);
      expect(shares.splits.find((r) => r.memberId === 'c')?.amountCents).toBe(250);
    }

    // 5. FULL_FOR_OTHER
    const full = computeExpenseSplits({
      totalCents: 5500,
      splitType: 'FULL_FOR_OTHER',
      entries: [{ memberId: 'b' }]
    });
    expect(full.ok).toBe(true);
    if (full.ok) {
      expect(full.splits).toEqual([
        { memberId: 'b', amountCents: 5500, percentage: null, shares: null }
      ]);
    }
    expect(
      computeExpenseSplits({
        totalCents: 5500,
        splitType: 'FULL_FOR_OTHER',
        entries: [{ memberId: 'a' }, { memberId: 'b' }]
      }).ok
    ).toBe(false);
  });

  it('validates multi-payer totals strictly', () => {
    expect(
      computeExpensePayers(10000, [
        { memberId: 'a', amount: 70 },
        { memberId: 'b', amount: 30 }
      ]).ok
    ).toBe(true);

    expect(
      computeExpensePayers(10000, [
        { memberId: 'a', amount: 70 },
        { memberId: 'b', amount: 25 }
      ]).ok
    ).toBe(false);

    expect(
      computeExpensePayers(10000, [
        { memberId: 'a', amount: 100 },
        { memberId: 'a', amount: 0 }
      ]).ok
    ).toBe(false);
  });

  it('computes net balances with direct CONFIRMED transfers and preserves sum === 0', () => {
    const members = [
      { memberId: 'a', displayName: 'Ana' },
      { memberId: 'b', displayName: 'Beto' },
      { memberId: 'c', displayName: 'Cami' }
    ];
    const expenses = [
      {
        payers: [
          { memberId: 'a', baseAmount: 90 },
          { memberId: 'b', baseAmount: 30 }
        ],
        splits: [
          { memberId: 'a', baseAmount: 40 },
          { memberId: 'b', baseAmount: 40 },
          { memberId: 'c', baseAmount: 40 }
        ]
      }
    ];
    // Ana +50, Beto -10, Cami -40
    const before = computeMemberNets(members, expenses, [
      {
        fromMemberId: 'c',
        toMemberId: 'a',
        baseAmount: 40,
        status: 'MARKED_PAID_BY_DEBTOR' // NOT confirmed yet!
      }
    ]);
    expect(before.find((n) => n.memberId === 'a')?.netCents).toBe(5000);
    expect(before.find((n) => n.memberId === 'b')?.netCents).toBe(-1000);
    expect(before.find((n) => n.memberId === 'c')?.netCents).toBe(-4000);
    expect(before.reduce((s, n) => s + n.netCents, 0)).toBe(0);

    const after = computeMemberNets(members, expenses, [
      {
        fromMemberId: 'c',
        toMemberId: 'a',
        baseAmount: 40,
        status: 'CONFIRMED'
      },
      {
        fromMemberId: 'b',
        toMemberId: 'a',
        baseAmount: 10,
        status: 'CONFIRMED'
      }
    ]);
    expect(after.every((n) => n.netCents === 0)).toBe(true);
  });

  it('uses exact-match pairing before greedy matching and reduces transfers vs bilateral', () => {
    const names = { a: 'Ana', b: 'Beto', c: 'Cami', d: 'Dani' };
    // Exact-match test: Ana +50, Beto -50, Cami +30, Dani -30 -> exactly 2 transfers
    const edges = simplifyDebts([
      { memberId: 'a', displayName: 'Ana', netCents: 5000 },
      { memberId: 'b', displayName: 'Beto', netCents: -5000 },
      { memberId: 'c', displayName: 'Cami', netCents: 3000 },
      { memberId: 'd', displayName: 'Dani', netCents: -3000 }
    ]);
    expect(edges).toHaveLength(2);
    expect(edges.reduce((s, e) => s + toCents(e.amountBase), 0)).toBe(8000);

    // Transitive chain A->B->C simplifies from 2 bilateral edges to 1
    const expenses = [
      {
        payers: [{ memberId: 'b', baseAmount: 100 }],
        splits: [{ memberId: 'a', baseAmount: 100 }]
      },
      {
        payers: [{ memberId: 'c', baseAmount: 100 }],
        splits: [{ memberId: 'b', baseAmount: 100 }]
      }
    ];
    const bilateral = computeBilateralEdges(expenses, names);
    expect(bilateral).toHaveLength(2);

    const nets = computeMemberNets(
      Object.entries(names).map(([memberId, displayName]) => ({
        memberId,
        displayName
      })),
      expenses,
      []
    );
    const simplified = simplifyDebts(nets);
    expect(simplified).toHaveLength(1);
    expect(simplified[0]).toEqual({
      fromMemberId: 'a',
      fromName: 'Ana',
      toMemberId: 'c',
      toName: 'Cami',
      amountBase: 100
    });
  });
});

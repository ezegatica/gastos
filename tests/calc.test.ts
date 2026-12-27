import { describe, expect, it } from 'vitest';
import { evaluateAmountExpression } from '../lib/calc';

describe('evaluateAmountExpression', () => {
  it('evaluates basic arithmetic and precedence', () => {
    expect(evaluateAmountExpression('100 + 50')).toEqual({ ok: true, value: 150 });
    expect(evaluateAmountExpression('10 + 20 * 3')).toEqual({ ok: true, value: 70 });
    expect(evaluateAmountExpression('(10 + 20) * 3')).toEqual({ ok: true, value: 90 });
    expect(evaluateAmountExpression('100 / 3')).toEqual({ ok: true, value: 33.33 });
    expect(evaluateAmountExpression('2 × 5 + 10 ÷ 2')).toEqual({ ok: true, value: 15 });
  });

  it('handles dot and comma decimal separators and thousands separators', () => {
    expect(evaluateAmountExpression('12,50 + 7,25')).toEqual({ ok: true, value: 19.75 });
    expect(evaluateAmountExpression('1.500,50 + 499,50')).toEqual({ ok: true, value: 2000 });
    expect(evaluateAmountExpression('1,500.50 * 2')).toEqual({ ok: true, value: 3001 });
    expect(evaluateAmountExpression('1.000.000 / 4')).toEqual({ ok: true, value: 250000 });
    expect(evaluateAmountExpression('  45.5  ')).toEqual({ ok: true, value: 45.5 });
  });

  it('handles unary signs safely', () => {
    expect(evaluateAmountExpression('+50 + 25')).toEqual({ ok: true, value: 75 });
    expect(evaluateAmountExpression('100 + (-20)')).toEqual({ ok: true, value: 80 });
    expect(evaluateAmountExpression('-(10 - 30)')).toEqual({ ok: true, value: 20 });
  });

  it('rejects negative results, division by zero, invalid tokens, and overly long expressions', () => {
    expect(evaluateAmountExpression('10 - 50').ok).toBe(false);
    expect(evaluateAmountExpression('10 / 0').ok).toBe(false);
    expect(evaluateAmountExpression('10 / (5 - 5)').ok).toBe(false);
    expect(evaluateAmountExpression('').ok).toBe(false);
    expect(evaluateAmountExpression('   ').ok).toBe(false);
    expect(evaluateAmountExpression('(10 + 20').ok).toBe(false);
    expect(evaluateAmountExpression('10 + abc').ok).toBe(false);
    expect(evaluateAmountExpression('process.exit(1)').ok).toBe(false);
    expect(evaluateAmountExpression('1+'.repeat(60) + '1').ok).toBe(false);
  });
});

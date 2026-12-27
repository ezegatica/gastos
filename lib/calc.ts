const MAX_EXPR_LENGTH = 100;

type CalcResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

type Token =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function normalizeNumberLiteral(raw: string): number | null {
  if (!raw) return null;

  const hasDot = raw.includes('.');
  const hasComma = raw.includes(',');
  let normalized = raw;

  if (hasDot && hasComma) {
    // Whichever appears last is the decimal separator; the other is thousands.
    const lastDot = raw.lastIndexOf('.');
    const lastComma = raw.lastIndexOf(',');
    if (lastComma > lastDot) {
      // e.g. 1.500,50 -> 1500.50
      normalized = raw.replace(/\./g, '').replace(',', '.');
    } else {
      // e.g. 1,500.50 -> 1500.50
      normalized = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (raw.match(/,/g) ?? []).length;
    if (commaCount === 1) {
      normalized = raw.replace(',', '.');
    } else if (/^\d{1,3}(,\d{3})+$/.test(raw)) {
      normalized = raw.replace(/,/g, '');
    } else {
      return null;
    }
  } else if (hasDot) {
    const dotCount = (raw.match(/\./g) ?? []).length;
    if (dotCount > 1) {
      if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
        normalized = raw.replace(/\./g, '');
      } else {
        return null;
      }
    }
  }

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function tokenize(input: string): { ok: true; tokens: Token[] } | { ok: false; error: string } {
  const cleaned = input
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-');

  const tokens: Token[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];

    if ((ch >= '0' && ch <= '9') || ch === '.' || ch === ',') {
      let end = i;
      while (
        end < cleaned.length &&
        ((cleaned[end] >= '0' && cleaned[end] <= '9') ||
          cleaned[end] === '.' ||
          cleaned[end] === ',')
      ) {
        end++;
      }
      const numRaw = cleaned.slice(i, end);
      const parsed = normalizeNumberLiteral(numRaw);
      if (parsed === null) {
        return { ok: false, error: `Número inválido: "${numRaw}"` };
      }
      tokens.push({ type: 'number', value: parsed });
      i = end;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    return { ok: false, error: `Carácter no permitido: "${ch}"` };
  }

  return { ok: true, tokens };
}

/**
 * Pure safe recursive-descent arithmetic evaluator (no eval / new Function).
 * Supports +, -, *, /, parentheses, unary +/-, and . / , decimal separators.
 * Rejects non-finite values, division by zero, NaN, and negative results.
 */
export function evaluateAmountExpression(input: string): CalcResult {
  if (typeof input !== 'string') {
    return { ok: false, error: 'Ingresá un monto válido' };
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: 'Ingresá un monto' };
  }

  if (trimmed.length > MAX_EXPR_LENGTH) {
    return {
      ok: false,
      error: `La expresión no puede superar ${MAX_EXPR_LENGTH} caracteres`
    };
  }

  const lexed = tokenize(trimmed);
  if (!lexed.ok) return lexed;

  const { tokens } = lexed;
  if (tokens.length === 0) {
    return { ok: false, error: 'Ingresá un monto' };
  }

  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  function parseExpression(): CalcResult {
    let left = parseTerm();
    if (!left.ok) return left;

    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const right = parseTerm();
        if (!right.ok) return right;
        left = {
          ok: true,
          value: tok.value === '+' ? left.value + right.value : left.value - right.value
        };
        if (!Number.isFinite(left.value)) {
          return { ok: false, error: 'El resultado es demasiado grande' };
        }
      } else {
        break;
      }
    }

    return left;
  }

  function parseTerm(): CalcResult {
    let left = parseUnary();
    if (!left.ok) return left;

    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        consume();
        const right = parseUnary();
        if (!right.ok) return right;
        if (tok.value === '/') {
          if (Math.abs(right.value) < 1e-12) {
            return { ok: false, error: 'No se puede dividir por cero' };
          }
          left = { ok: true, value: left.value / right.value };
        } else {
          left = { ok: true, value: left.value * right.value };
        }
        if (!Number.isFinite(left.value)) {
          return { ok: false, error: 'El resultado es demasiado grande' };
        }
      } else {
        break;
      }
    }

    return left;
  }

  function parseUnary(): CalcResult {
    const tok = peek();
    if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const operand = parseUnary();
      if (!operand.ok) return operand;
      return {
        ok: true,
        value: tok.value === '-' ? -operand.value : operand.value
      };
    }
    return parsePrimary();
  }

  function parsePrimary(): CalcResult {
    const tok = peek();
    if (!tok) {
      return { ok: false, error: 'Expresión incompleta' };
    }

    if (tok.type === 'number') {
      consume();
      return { ok: true, value: tok.value };
    }

    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpression();
      if (!inner.ok) return inner;
      const close = peek();
      if (!close || close.type !== 'rparen') {
        return { ok: false, error: 'Falta cerrar paréntesis' };
      }
      consume();
      return inner;
    }

    return { ok: false, error: 'Sintaxis de expresión inválida' };
  }

  const result = parseExpression();
  if (!result.ok) return result;

  if (pos !== tokens.length) {
    return { ok: false, error: 'Sintaxis de expresión inválida' };
  }

  if (!Number.isFinite(result.value) || Number.isNaN(result.value)) {
    return { ok: false, error: 'El resultado no es un número válido' };
  }

  const rounded = Math.round((result.value + Number.EPSILON) * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;

  if (normalized < 0) {
    return { ok: false, error: 'El monto no puede ser negativo' };
  }

  return { ok: true, value: normalized };
}

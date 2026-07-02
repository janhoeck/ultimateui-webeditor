/**
 * Numeric expression grammar + placeholder handling, mirroring the plugin's
 * parseExpression/evaluateNumericExpression (GuiTemplateResolver /
 * GuiServiceUtilitySupport) and resolveRuntimeNumericPlaceholderWithConstraints
 * (GuiServiceRenderSupport:291). See reference/decompiled-semantics.md C.3/C.4.
 *
 * Grammar: + - * / ( ), unary +/-, decimal numbers. No modulo, exponents or
 * functions. Division by zero throws (the plugin throws too).
 */

export class ExpressionError extends Error {}

// ---------------------------------------------------------------------------
// Expression evaluation

export function evaluateExpression(text: string): number {
  const parser = new Parser(text);
  const value = parser.parseExpression();
  parser.skipWhitespace();
  if (!parser.atEnd()) {
    throw new ExpressionError(
      `Unexpected character '${text[parser.pos]}' at ${parser.pos} in "${text}"`,
    );
  }
  return value;
}

class Parser {
  pos = 0;
  constructor(private readonly text: string) {}

  atEnd(): boolean {
    return this.pos >= this.text.length;
  }

  skipWhitespace(): void {
    while (!this.atEnd() && /\s/.test(this.text[this.pos])) this.pos++;
  }

  peek(): string {
    return this.text[this.pos] ?? "";
  }

  parseExpression(): number {
    let value = this.parseTerm();
    for (;;) {
      this.skipWhitespace();
      const op = this.peek();
      if (op === "+" || op === "-") {
        this.pos++;
        const rhs = this.parseTerm();
        value = op === "+" ? value + rhs : value - rhs;
      } else {
        return value;
      }
    }
  }

  private parseTerm(): number {
    let value = this.parseFactor();
    for (;;) {
      this.skipWhitespace();
      const op = this.peek();
      if (op === "*" || op === "/") {
        this.pos++;
        const rhs = this.parseFactor();
        if (op === "*") {
          value *= rhs;
        } else {
          if (rhs === 0) throw new ExpressionError("Division by zero");
          value /= rhs;
        }
      } else {
        return value;
      }
    }
  }

  private parseFactor(): number {
    this.skipWhitespace();
    const ch = this.peek();
    if (ch === "+") {
      this.pos++;
      return this.parseFactor();
    }
    if (ch === "-") {
      this.pos++;
      return -this.parseFactor();
    }
    if (ch === "(") {
      this.pos++;
      const value = this.parseExpression();
      this.skipWhitespace();
      if (this.peek() !== ")") throw new ExpressionError("Missing closing parenthesis");
      this.pos++;
      return value;
    }
    return this.parseNumber();
  }

  private parseNumber(): number {
    this.skipWhitespace();
    const match = /^[0-9]+(?:\.[0-9]*)?|^\.[0-9]+/.exec(this.text.slice(this.pos));
    if (!match) {
      throw new ExpressionError(
        `Expected a number at ${this.pos} in "${this.text}"`,
      );
    }
    this.pos += match[0].length;
    return parseFloat(match[0]);
  }
}

// ---------------------------------------------------------------------------
// Placeholders

export type PlaceholderResolver = (name: string) => string | number | undefined;

const DOUBLE_PERCENT_RE = /%%([A-Za-z0-9_:\-.]+)%%/g;
// A placeholder token: %body% where body may carry ,MIN=..;MAX=..,DEFAULT=..
const TOKEN_RE = /%([^%\s][^%]*)%/g;
const CONSTRAINT_RE = /[,;]\s*(MIN|MAX|DEFAULT)\s*=\s*([-+]?\d+(?:[.,]\d+)?)\s*/gi;

/** Format a number like Java BigDecimal.stripTrailingZeros().toPlainString(). */
function stripTrailingZeros(value: number): string {
  let s = value.toFixed(10);
  s = s.replace(/\.?0+$/, "");
  return s === "" || s === "-" ? "0" : s;
}

/**
 * Substitute %name% tokens (PlaceholderAPI stand-in). Unknown placeholders are
 * left untouched. Supports the plugin's numeric MIN/MAX/DEFAULT constraints
 * inside the token.
 */
export function substitutePlaceholders(
  text: string,
  resolve: PlaceholderResolver,
): string {
  // The plugin normalizes %%name%% to %name% first.
  let out = text.replace(DOUBLE_PERCENT_RE, "%$1%");
  out = out.replace(TOKEN_RE, (token, body: string) => {
    let min: number | undefined;
    let max: number | undefined;
    let def: number | undefined;
    let sawConstraint = false;
    const name = body
      .replace(CONSTRAINT_RE, (_m, key: string, value: string) => {
        sawConstraint = true;
        const num = parseFloat(value.replace(",", "."));
        const k = key.toUpperCase();
        if (k === "MIN") min = num;
        else if (k === "MAX") max = num;
        else def = num;
        return "";
      })
      .trim();
    const resolved = resolve(name);
    if (!sawConstraint) {
      return resolved === undefined ? token : String(resolved);
    }
    let num =
      resolved === undefined ? NaN : parseFloat(String(resolved).replace(",", "."));
    if (!Number.isFinite(num)) {
      if (def === undefined) return token;
      num = def;
    }
    if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
    if (min !== undefined) num = Math.max(min, num);
    if (max !== undefined) num = Math.min(max, num);
    return stripTrailingZeros(num);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Numeric field resolution (raw YAML value -> number for preview)

/**
 * Resolve a numeric block field the way the renderer does: numbers pass
 * through; strings get placeholder substitution then expression evaluation.
 * Returns undefined when the value cannot be resolved (e.g. unknown
 * placeholder without constraints) so callers can fall back to a default.
 */
export function resolveNumericValue(
  raw: string | number | null | undefined,
  resolve: PlaceholderResolver = () => undefined,
): number | undefined {
  if (raw == null) return undefined;
  if (typeof raw === "number") return raw;
  const substituted = substitutePlaceholders(raw, resolve);
  try {
    return evaluateExpression(substituted);
  } catch {
    return undefined;
  }
}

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

/**
 * Whether user-typed text is acceptable for a numeric block field (QA-A2):
 * a plain number, an expression the plugin's grammar can evaluate, or any
 * %placeholder%-carrying value (those resolve at runtime, so they are always
 * allowed). Property editors use this to flag garbage before it reaches the
 * saved file — input rejected here would make the plugin fail to evaluate
 * the field in-game.
 */
export function isValidNumericInput(text: string): boolean {
  const t = text.trim();
  if (t === "") return false;
  // Placeholder tokens (incl. MIN/MAX/DEFAULT constraint forms) are resolved
  // by PlaceholderAPI at runtime — accept them verbatim.
  if (t.includes("%")) return true;
  try {
    evaluateExpression(t);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Placeholders

export type PlaceholderResolver = (name: string) => string | number | undefined;

const DOUBLE_PERCENT_RE = /%%([A-Za-z0-9_:\-.]+)%%/g;
// A placeholder token: %body% where body may carry ,MIN=..;MAX=..,DEFAULT=..
const TOKEN_RE = /%([^%\s][^%]*)%/g;
// Separator before a constraint may be ','/';' or plain whitespace. No
// trailing \s* — it would swallow the next constraint's separator.
const CONSTRAINT_RE = /[,;\s]\s*(MIN|MAX|DEFAULT)\s*=\s*([-+]?\d+(?:[.,]\d+)?)/gi;
// HANDOFF §4.11 trailing form: `%name% MIN=1,MAX=20,DEFAULT=20%` — the clamp
// clause follows the CLOSING '%' and is terminated by a final '%' (QA-C3).
const TRAILING_CONSTRAINT_RE =
  /%([^%\s][^%]*)%((?:\s*(?:MIN|MAX|DEFAULT)\s*=\s*[-+]?\d+(?:[.,]\d+)?\s*[,;]?)+)%/gi;

/** Format a number like Java BigDecimal.stripTrailingZeros().toPlainString(). */
function stripTrailingZeros(value: number): string {
  let s = value.toFixed(10);
  s = s.replace(/\.?0+$/, "");
  return s === "" || s === "-" ? "0" : s;
}

/** Full-string numeric parse (Java Double.parseDouble semantics — "12abc" is NOT 12). */
function parseStrictNumber(text: string): number {
  const t = text.trim().replace(",", ".");
  return /^[-+]?\d+(?:\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
}

interface Constraints {
  min?: number;
  max?: number;
  def?: number;
}

/** Clamp a resolved placeholder; undefined = keep the original token. */
function applyConstraints(
  resolved: string | number | undefined,
  c: Constraints,
): string | undefined {
  let num = resolved === undefined ? NaN : parseStrictNumber(String(resolved));
  if (!Number.isFinite(num)) {
    if (c.def === undefined) return undefined;
    num = c.def;
  }
  let { min, max } = c;
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  if (min !== undefined) num = Math.max(min, num);
  if (max !== undefined) num = Math.min(max, num);
  return stripTrailingZeros(num);
}

/**
 * Substitute %name% tokens (PlaceholderAPI stand-in). Unknown placeholders are
 * left untouched. Supports the plugin's numeric MIN/MAX/DEFAULT constraints
 * both inside the token and in the trailing `%name% MIN=..%` form.
 */
export function substitutePlaceholders(
  text: string,
  resolve: PlaceholderResolver,
): string {
  // The plugin normalizes %%name%% to %name% first.
  let out = text.replace(DOUBLE_PERCENT_RE, "%$1%");
  out = out.replace(TRAILING_CONSTRAINT_RE, (token, body: string, ctext: string) => {
    const c: Constraints = {};
    for (const m of ctext.matchAll(/(MIN|MAX|DEFAULT)\s*=\s*([-+]?\d+(?:[.,]\d+)?)/gi)) {
      const num = parseFloat(m[2].replace(",", "."));
      const k = m[1].toUpperCase();
      if (k === "MIN") c.min = num;
      else if (k === "MAX") c.max = num;
      else c.def = num;
    }
    return applyConstraints(resolve(body.trim()), c) ?? token;
  });
  out = out.replace(TOKEN_RE, (token, body: string) => {
    const c: Constraints = {};
    let sawConstraint = false;
    const name = body
      .replace(CONSTRAINT_RE, (_m, key: string, value: string) => {
        sawConstraint = true;
        const num = parseFloat(value.replace(",", "."));
        const k = key.toUpperCase();
        if (k === "MIN") c.min = num;
        else if (k === "MAX") c.max = num;
        else c.def = num;
        return "";
      })
      .trim();
    const resolved = resolve(name);
    if (!sawConstraint) {
      return resolved === undefined ? token : String(resolved);
    }
    return applyConstraints(resolved, c) ?? token;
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
  // Non-finite values (`.nan`/`.inf` scalars) must not leak into canvas
  // math/CSS transforms — treat them as unresolvable (QA-C5).
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  const substituted = substitutePlaceholders(raw, resolve);
  try {
    const value = evaluateExpression(substituted);
    return Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

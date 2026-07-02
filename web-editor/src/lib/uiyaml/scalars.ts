/**
 * SnakeYAML-exact scalar resolution and emission.
 *
 * The plugin reads/writes files through Bukkit's YamlConfiguration, which uses
 * SnakeYAML with YAML 1.1 resolution. That differs from YAML 1.2 in ways that
 * matter for these files (e.g. `080808` is a STRING in 1.1 but an int in 1.2;
 * `000000` is an octal int; `on`/`yes` are booleans). We therefore parse with
 * the `yaml` package's failsafe schema (no scalar resolution) and resolve
 * scalars here with SnakeYAML's own resolver regexes (Resolver.java).
 */

import { UScalarKind, UScalarValue } from "./tree";

// SnakeYAML Resolver.java implicit-resolver patterns (anchored).
const BOOL_RE =
  /^(?:yes|Yes|YES|no|No|NO|true|True|TRUE|false|False|FALSE|on|On|ON|off|Off|OFF)$/;
const FLOAT_RE =
  /^(?:[-+]?(?:[0-9][0-9_]*)\.[0-9_]*(?:[eE][-+]?[0-9]+)?|[-+]?\.[0-9_]+(?:[eE][-+]?[0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const INT_RE =
  /^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?(?:0|[1-9][0-9_]*)|[-+]?0x[0-9a-fA-F_]+|[-+]?[1-9][0-9_]*(?::[0-5]?[0-9])+)$/;
const NULL_RE = /^(?:~|null|Null|NULL|)$/;
const TIMESTAMP_RE =
  /^(?:[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]|[0-9][0-9][0-9][0-9]-[0-9][0-9]?-[0-9][0-9]?(?:[Tt]|[ \t]+)[0-9][0-9]?:[0-9][0-9]:[0-9][0-9](?:\.[0-9]*)?(?:[ \t]*(?:Z|[-+][0-9][0-9]?(?::[0-9][0-9])?))?)$/;
const MERGE_RE = /^(?:<<)$/;
const VALUE_RE = /^(?:=)$/;

export interface ClassifiedScalar {
  kind: UScalarKind;
  value: UScalarValue;
}

/** Resolve a PLAIN scalar's kind + JS value the way SnakeYAML 1.1 would. */
export function classifyPlainScalar(text: string): ClassifiedScalar {
  if (NULL_RE.test(text)) return { kind: "null", value: null };
  if (BOOL_RE.test(text)) {
    const truthy = /^(?:yes|Yes|YES|true|True|TRUE|on|On|ON)$/.test(text);
    return { kind: "bool", value: truthy };
  }
  if (FLOAT_RE.test(text)) return { kind: "float", value: parseFloatToken(text) };
  if (INT_RE.test(text)) return { kind: "int", value: parseIntToken(text) };
  // Timestamps resolve to dates in SnakeYAML; we keep them as strings (the
  // editor never edits them) but must re-quote correctly on emit.
  return { kind: "str", value: text };
}

export function parseIntToken(text: string): number {
  let s = text.replace(/_/g, "");
  let sign = 1;
  if (s.startsWith("-")) {
    sign = -1;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (s.startsWith("0b")) return sign * parseInt(s.slice(2), 2);
  if (s.startsWith("0x")) return sign * parseInt(s.slice(2), 16);
  if (s.includes(":"))
    return sign * s.split(":").reduce((acc, p) => acc * 60 + parseInt(p, 10), 0);
  if (s.length > 1 && s.startsWith("0")) return sign * parseInt(s, 8);
  return sign * parseInt(s, 10);
}

export function parseFloatToken(text: string): number {
  let s = text.replace(/_/g, "");
  if (/^[-+]?\.(?:inf|Inf|INF)$/.test(s)) return s.startsWith("-") ? -Infinity : Infinity;
  if (/^\.(?:nan|NaN|NAN)$/.test(s)) return NaN;
  if (/^[-+]?[0-9][0-9]*(?::[0-5]?[0-9])+\.[0-9]*$/.test(s)) {
    const neg = s.startsWith("-");
    if (neg || s.startsWith("+")) s = s.slice(1);
    const parts = s.split(":");
    const last = parseFloat(parts.pop()!);
    const base = parts.reduce((acc, p) => acc * 60 + parseInt(p, 10), 0);
    const v = base * 60 + last;
    return neg ? -v : v;
  }
  return parseFloat(s);
}

// ---------------------------------------------------------------------------
// Emission

/**
 * Format a Java-double-style float. SnakeYAML represents Java doubles with a
 * mandatory fraction part ("94.0"), which is why the plugin's files contain
 * `layer: 1.0`. Integer-valued floats therefore get an explicit ".0".
 */
export function formatFloat(value: number): string {
  if (Number.isNaN(value)) return ".nan";
  if (value === Infinity) return ".inf";
  if (value === -Infinity) return "-.inf";
  if (Object.is(value, -0)) return "-0.0";
  const s = String(value);
  const exp = /^([-+]?\d+)(?:\.(\d+))?e([-+]?\d+)$/.exec(s);
  if (exp) {
    // JS exponent form ("1e+21", "1e-7") lacks the dot SnakeYAML 1.1's float
    // regex requires — it would reload as a STRING (QA-G3). Normalize to the
    // Java-style "1.0E21" / "1.0E-7" the plugin itself writes.
    return `${exp[1]}.${exp[2] ?? "0"}E${exp[3].replace(/^\+/, "")}`;
  }
  if (Number.isInteger(value) && !/[.eE]/.test(s)) return `${s}.0`;
  return s;
}

export function formatInt(value: number): string {
  const t = Math.trunc(value);
  const s = String(t);
  // Integers beyond ~1e21 stringify in exponent form, which SnakeYAML would
  // reload as a string — expand via BigInt instead (QA-G3).
  return /[eE]/.test(s) ? BigInt(t).toString() : s;
}

/** YAML printable-character check (YAML 1.1 c-printable). */
function isPrintable(ch: string): boolean {
  const c = ch.codePointAt(0)!;
  return (
    c === 0x09 ||
    c === 0x0a ||
    c === 0x0d ||
    (c >= 0x20 && c <= 0x7e) ||
    c === 0x85 ||
    (c >= 0xa0 && c <= 0xd7ff) ||
    (c >= 0xe000 && c <= 0xfffd) ||
    (c >= 0x10000 && c <= 0x10ffff)
  );
}

function allPrintable(s: string): boolean {
  for (const ch of s) if (!isPrintable(ch)) return false;
  return true;
}

/** Line breaks + tab that force quoting decisions. */
const BREAK_OR_TAB_RE = /[\n\r\t\x85\u2028\u2029]/;

/**
 * Whether a string can be emitted as a PLAIN scalar in block context without
 * changing meaning under SnakeYAML 1.1 (mirrors Emitter.analyzeScalar +
 * resolver checks).
 */
export function plainAllowed(s: string): boolean {
  if (s === "") return false;
  // Would re-resolve as a non-string type.
  if (
    BOOL_RE.test(s) ||
    FLOAT_RE.test(s) ||
    INT_RE.test(s) ||
    NULL_RE.test(s) ||
    TIMESTAMP_RE.test(s) ||
    MERGE_RE.test(s) ||
    VALUE_RE.test(s)
  ) {
    return false;
  }
  if (/^\s|\s$/.test(s)) return false;
  if (BREAK_OR_TAB_RE.test(s)) return false;
  const first = s[0];
  if ("#,[]{}&*!|>'\"%@`".includes(first)) return false;
  if ((first === "-" || first === "?" || first === ":") && (s.length === 1 || s[1] === " "))
    return false;
  if (/:(?: |$)/.test(s)) return false; // ": " or trailing ":"
  if (/ #/.test(s)) return false;
  if (!allPrintable(s)) return false;
  return true;
}

const DOUBLE_ESCAPES = new Map<string, string>([
  ["\0", "\\0"],
  ["\x07", "\\a"],
  ["\b", "\\b"],
  ["\t", "\\t"],
  ["\n", "\\n"],
  ["\x0b", "\\v"],
  ["\f", "\\f"],
  ["\r", "\\r"],
  ["\x1b", "\\e"],
  ['"', '\\"'],
  ["\\", "\\\\"],
  ["\x85", "\\N"],
  [" ", "\\_"],
  [" ", "\\L"],
  [" ", "\\P"],
]);

function quoteDouble(s: string): string {
  let out = '"';
  for (const ch of s) {
    const esc = DOUBLE_ESCAPES.get(ch);
    if (esc) {
      out += esc;
    } else if (!isPrintable(ch)) {
      const c = ch.codePointAt(0)!;
      if (c <= 0xff) out += `\\x${c.toString(16).padStart(2, "0").toUpperCase()}`;
      else if (c <= 0xffff) out += `\\u${c.toString(16).padStart(4, "0").toUpperCase()}`;
      else out += `\\U${c.toString(16).padStart(8, "0").toUpperCase()}`;
    } else {
      out += ch;
    }
  }
  return out + '"';
}

function quoteSingle(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

/** Emit a string value the way SnakeYAML would (plain if safe, else quoted). */
export function formatString(s: string): string {
  if (plainAllowed(s)) return s;
  if (allPrintable(s) && !BREAK_OR_TAB_RE.test(s)) return quoteSingle(s);
  return quoteDouble(s);
}

/** Format any scalar value for emission (used when no verbatim source exists). */
export function formatScalarValue(kind: UScalarKind, value: UScalarValue): string {
  switch (kind) {
    case "null":
      return value === null ? "null" : formatString(String(value));
    case "bool":
      return value ? "true" : "false";
    case "int":
      return typeof value === "number" ? formatInt(value) : formatString(String(value));
    case "float":
      return typeof value === "number" ? formatFloat(value) : formatString(String(value));
    case "str":
      return formatString(String(value ?? ""));
  }
}

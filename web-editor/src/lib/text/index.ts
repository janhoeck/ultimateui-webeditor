/**
 * Parser for UltimateUI's MiniMessage-like text syntax (HANDOFF §4.12):
 * `<#hex>` colors, `<#a>…</#b>` gradients, legacy `&`/`§` codes, `<font:…>`,
 * `<tooltip:…>`, `<link:…>`, `</reset>`. Placeholders (%…%) stay raw — the
 * in-game editor shows them unresolved in edit mode too. Unknown tags pass
 * through as literal text.
 */

export interface McTextSpan {
  text: string;
  /** Solid color, or gradient start when gradientTo is set (6-hex lowercase). */
  color?: string;
  gradientTo?: string;
  font?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  obfuscated?: boolean;
  tooltip?: string;
  link?: string;
}

const LEGACY_COLORS: Record<string, string> = {
  "0": "000000",
  "1": "0000aa",
  "2": "00aa00",
  "3": "00aaaa",
  "4": "aa0000",
  "5": "aa00aa",
  "6": "ffaa00",
  "7": "aaaaaa",
  "8": "555555",
  "9": "5555ff",
  a: "55ff55",
  b: "55ffff",
  c: "ff5555",
  d: "ff55ff",
  e: "ffff55",
  f: "ffffff",
};

interface State {
  color?: string;
  font?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  obfuscated?: boolean;
  tooltip?: string;
  link?: string;
}

const TAG_RES: [RegExp, (m: RegExpExecArray, ctx: Ctx) => void][] = [
  [
    /^<#([0-9a-fA-F]{6})>/,
    (m, ctx) => {
      ctx.flush();
      ctx.state.color = m[1].toLowerCase();
      ctx.gradientStart = ctx.spans.length;
    },
  ],
  [
    /^<\/#([0-9a-fA-F]{6})>/,
    (m, ctx) => {
      ctx.flush();
      // A close tag without an open <#hex> is ignored — it must never
      // retroactively repaint earlier spans (QA-C4).
      if (ctx.gradientStart === undefined) return;
      const to = m[1].toLowerCase();
      // Apply the gradient to every span emitted since the opening color tag.
      for (let i = ctx.gradientStart; i < ctx.spans.length; i++) {
        if (ctx.spans[i].color) ctx.spans[i].gradientTo = to;
      }
      ctx.state.color = to;
      ctx.gradientStart = undefined;
    },
  ],
  [
    // MiniMessage tags are case-insensitive (QA-C8)
    /^<font:([^>]+)>/i,
    (m, ctx) => {
      ctx.flush();
      ctx.state.font = m[1];
    },
  ],
  [
    // close tag restores the default font (QA-C8)
    /^<\/font>/i,
    (_m, ctx) => {
      ctx.flush();
      ctx.state.font = undefined;
    },
  ],
  [
    /^<\/?reset>/i,
    (_m, ctx) => {
      ctx.flush();
      ctx.state = {};
    },
  ],
  [
    /^<tooltip:([^>]*)>/i,
    (m, ctx) => {
      ctx.flush();
      ctx.state.tooltip = m[1];
    },
  ],
  [
    /^<\/tooltip>/i,
    (_m, ctx) => {
      ctx.flush();
      ctx.state.tooltip = undefined;
    },
  ],
  [
    /^<link:([^>]*)>/i,
    (m, ctx) => {
      ctx.flush();
      ctx.state.link = m[1];
    },
  ],
  [
    /^<\/link>/i,
    (_m, ctx) => {
      ctx.flush();
      ctx.state.link = undefined;
    },
  ],
  [
    // BungeeCord hex chain: &x&f&f&5&5&f&f (QA-C8)
    /^[&§][xX]((?:[&§][0-9a-fA-F]){6})/,
    (m, ctx) => {
      ctx.flush();
      ctx.state.color = m[1].replace(/[&§]/g, "").toLowerCase();
      ctx.state.bold = ctx.state.italic = undefined;
      ctx.state.underline = ctx.state.strikethrough = ctx.state.obfuscated = undefined;
    },
  ],
  [
    /^[&§]([0-9a-fA-F])/,
    (m, ctx) => {
      ctx.flush();
      // A legacy color code resets the legacy styles (vanilla semantics).
      ctx.state.color = LEGACY_COLORS[m[1].toLowerCase()];
      ctx.state.bold = ctx.state.italic = undefined;
      ctx.state.underline = ctx.state.strikethrough = ctx.state.obfuscated = undefined;
    },
  ],
  [
    /^[&§]([k-orK-OR])/,
    (m, ctx) => {
      const code = m[1].toLowerCase();
      ctx.flush();
      if (code === "r") {
        ctx.state = {};
      } else if (code === "l") ctx.state.bold = true;
      else if (code === "o") ctx.state.italic = true;
      else if (code === "n") ctx.state.underline = true;
      else if (code === "m") ctx.state.strikethrough = true;
      else if (code === "k") ctx.state.obfuscated = true;
    },
  ],
];

class Ctx {
  spans: McTextSpan[] = [];
  state: State = {};
  buffer = "";
  gradientStart: number | undefined;

  flush(): void {
    if (this.buffer === "") return;
    const s = this.state;
    this.spans.push({
      text: this.buffer,
      ...(s.color !== undefined && { color: s.color }),
      ...(s.font !== undefined && { font: s.font }),
      ...(s.bold && { bold: true }),
      ...(s.italic && { italic: true }),
      ...(s.underline && { underline: true }),
      ...(s.strikethrough && { strikethrough: true }),
      ...(s.obfuscated && { obfuscated: true }),
      ...(s.tooltip !== undefined && { tooltip: s.tooltip }),
      ...(s.link !== undefined && { link: s.link }),
    });
    this.buffer = "";
  }
}

export function parseMcText(input: string): McTextSpan[] {
  const ctx = new Ctx();
  let i = 0;
  outer: while (i < input.length) {
    const rest = input.slice(i);
    for (const [re, apply] of TAG_RES) {
      const m = re.exec(rest);
      if (m) {
        apply(m, ctx);
        i += m[0].length;
        continue outer;
      }
    }
    ctx.buffer += input[i];
    i++;
  }
  ctx.flush();
  if (ctx.spans.length === 0) ctx.spans.push({ text: "" });
  return ctx.spans;
}

/** Plain text with all formatting tags removed (for layer labels, search). */
export function stripMcTags(input: string): string {
  return parseMcText(input)
    .map((s) => s.text)
    .join("");
}

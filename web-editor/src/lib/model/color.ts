/**
 * Hex color normalization matching normalizeHexColor (GUS:1508-1536):
 * accepts `rrggbb`, `#rrggbb`, `<#rrggbb>`, `&#rrggbb` and decimal ints,
 * normalized to lowercase 6-digit hex; invalid input -> null.
 */
export function normalizeHexColor(input: string | number | null | undefined): string | null {
  if (input == null) return null;
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0 || input > 0xffffff) return null;
    return Math.trunc(input).toString(16).padStart(6, "0");
  }
  let s = input.trim().toLowerCase();
  if (s.startsWith("<#") && s.endsWith(">")) s = s.slice(2, -1);
  else if (s.startsWith("&#")) s = s.slice(2);
  else if (s.startsWith("#")) s = s.slice(1);
  if (/^[0-9a-f]{6}$/.test(s)) return s;
  if (/^[0-9]+$/.test(s)) {
    const n = parseInt(s, 10);
    if (n >= 0 && n <= 0xffffff) return n.toString(16).padStart(6, "0");
  }
  return null;
}

/** CSS color string for a normalized hex + file opacity (0-255). */
export function hexToCss(hex: string, opacity255 = 255): string {
  const alpha = Math.max(0, Math.min(255, opacity255)) / 255;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(4).replace(/\.?0+$/, "") || "0"})`;
}

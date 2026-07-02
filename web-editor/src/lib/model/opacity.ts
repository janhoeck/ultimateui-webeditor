import { UScalarValue } from "../uiyaml";

/** readOpacity (GUS:802-805): round, clamp 0..255, default 255. */
export function readOpacity(raw: UScalarValue | undefined): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 255;
  return Math.max(0, Math.min(255, Math.round(raw)));
}

/** File scale (0-255) -> editor UI scale (0-100). */
export function fileOpacityToUi(fileValue: number): number {
  return Math.round((readOpacity(fileValue) / 255) * 100);
}

/** Editor UI scale (0-100) -> file scale (0-255). */
export function uiOpacityToFile(uiValue: number): number {
  const clamped = Math.max(0, Math.min(100, uiValue));
  return Math.round((clamped / 100) * 255);
}

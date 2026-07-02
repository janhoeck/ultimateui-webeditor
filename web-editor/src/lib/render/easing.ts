/**
 * Easing curves for the 11 canonical interpolation modes
 * (AnimationMath.applyInterpolation). Standard formulas; all satisfy
 * f(0)=0 and f(1)=1.
 */

export type EasingMode =
  | "linear"
  | "smooth"
  | "ease-in"
  | "ease-out"
  | "bezier"
  | "bounce"
  | "bounce-in"
  | "bounce-out"
  | "back"
  | "back-in"
  | "back-out";

function bounceOut(u: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (u < 1 / d1) return n1 * u * u;
  if (u < 2 / d1) return n1 * (u -= 1.5 / d1) * u + 0.75;
  if (u < 2.5 / d1) return n1 * (u -= 2.25 / d1) * u + 0.9375;
  return n1 * (u -= 2.625 / d1) * u + 0.984375;
}

const BACK_C1 = 1.70158;
const BACK_C3 = BACK_C1 + 1;

export function applyEasing(mode: string, u: number): number {
  const t = Math.max(0, Math.min(1, u));
  switch (mode) {
    case "smooth": // ease-in-out (smoothstep-like)
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case "ease-in":
      return t * t;
    case "ease-out":
      return 1 - (1 - t) * (1 - t);
    case "bezier": // cubic ease-in-out
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case "bounce":
    case "bounce-out":
      return bounceOut(t);
    case "bounce-in":
      return 1 - bounceOut(1 - t);
    case "back":
    case "back-out":
      return 1 + BACK_C3 * Math.pow(t - 1, 3) + BACK_C1 * Math.pow(t - 1, 2);
    case "back-in":
      return BACK_C3 * t * t * t - BACK_C1 * t * t;
    case "linear":
    default:
      return t;
  }
}

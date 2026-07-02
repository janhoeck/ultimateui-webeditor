/** Minimal 2D affine matrix (column-major, CSS matrix() order). */
export interface Mat {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTITY: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** m ∘ n — apply n first, then m. */
export function multiply(m: Mat, n: Mat): Mat {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

export function translation(tx: number, ty: number): Mat {
  return { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty };
}

export function rotationDeg(deg: number): Mat {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
}

export function applyMatrix(m: Mat, x: number, y: number): { x: number; y: number } {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

export function toCssMatrix(m: Mat): string {
  return `matrix(${m.a}, ${m.b}, ${m.c}, ${m.d}, ${m.e}, ${m.f})`;
}

/** Invert an affine transform (rotation/translation/scale — det must be non-zero). */
export function invertMatrix(m: Mat): Mat {
  const det = m.a * m.d - m.b * m.c;
  if (det === 0) throw new Error("Matrix is not invertible");
  const a = m.d / det;
  const b = -m.b / det;
  const c = -m.c / det;
  const d = m.a / det;
  return {
    a,
    b,
    c,
    d,
    e: -(a * m.e + c * m.f),
    f: -(b * m.e + d * m.f),
  };
}

/** Transform a direction vector (ignores translation). */
export function applyMatrixVector(m: Mat, dx: number, dy: number): { x: number; y: number } {
  return { x: m.a * dx + m.c * dy, y: m.b * dx + m.d * dy };
}

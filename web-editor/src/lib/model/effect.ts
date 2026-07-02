import { UDocument, UMap, isMap } from "../uiyaml";
import { resolveNumericValue } from "../expr";
import { getPathValue, removeAliased, setAliased } from "./paths";

/** Effect animation types observed in the docs/examples. */
export type EffectType = "move" | "scale";

/**
 * Typed view over an effect file (contents/effects/*.yml, HANDOFF §4.6).
 * Fields like scale-x may be percent strings ("2%") — kept verbatim.
 */
export class EffectModel {
  constructor(readonly doc: UDocument) {
    if (!isMap(doc.root)) doc.root = { t: "map", entries: [] };
  }

  static create(id: string, name: string, type: EffectType): EffectModel {
    const doc: UDocument = { root: null, newline: "\n", trailingNewline: true };
    const fx = new EffectModel(doc);
    fx.setString("id", id);
    fx.setString("name", name);
    fx.setString("type", type);
    return fx;
  }

  private root(): UMap {
    return this.doc.root as UMap;
  }

  private str(key: string): string | undefined {
    const v = getPathValue(this.root(), key);
    return v == null ? undefined : String(v);
  }

  private num(key: string, fallback: number): number {
    const v = getPathValue(this.root(), key);
    if (v == null || typeof v === "boolean") return fallback;
    return resolveNumericValue(v) ?? fallback;
  }

  private bool(key: string, fallback: boolean): boolean {
    const v = getPathValue(this.root(), key);
    return typeof v === "boolean" ? v : fallback;
  }

  private setString(key: string, value: string): void {
    setAliased(this.root(), [key], key, value, "str");
  }

  private setNumber(key: string, value: number): void {
    setAliased(this.root(), [key], key, value, Number.isInteger(value) ? "int" : "float");
  }

  id(): string {
    return this.str("id") ?? "";
  }
  displayName(): string {
    return this.str("name") ?? this.id();
  }
  type(): EffectType {
    return this.str("type") === "scale" ? "scale" : "move";
  }
  closeReversed(): boolean {
    return this.bool("close-reversed", false);
  }
  amountPercent(): number {
    return this.num("amount-percent", 0);
  }
  /** May be a percent string like "2%" — returned verbatim. */
  scaleX(): string | number | undefined {
    const v = getPathValue(this.root(), "scale-x");
    return v == null || typeof v === "boolean" ? undefined : v;
  }
  scaleY(): string | number | undefined {
    const v = getPathValue(this.root(), "scale-y");
    return v == null || typeof v === "boolean" ? undefined : v;
  }
  moveX(): number {
    return this.num("move-x", 0);
  }
  moveY(): number {
    return this.num("move-y", 0);
  }
  startX(): number {
    return this.num("start-x", 0);
  }
  startY(): number {
    return this.num("start-y", 0);
  }
  opacityDelta(): number {
    return this.num("opacity-delta", 0);
  }
  rotationDeg(): number {
    return this.num("rotation-deg", 0);
  }
  durationMs(): number {
    return this.num("duration-ms", 250);
  }
  interpolation(): string {
    return this.str("interpolation") ?? "linear";
  }

  setId(v: string): void {
    this.setString("id", v);
  }
  setDisplayName(v: string): void {
    this.setString("name", v);
  }
  setType(v: EffectType): void {
    this.setString("type", v);
  }
  setCloseReversed(v: boolean): void {
    setAliased(this.root(), ["close-reversed"], "close-reversed", v, "bool");
  }
  setAmountPercent(v: number): void {
    this.setNumber("amount-percent", v);
  }
  /**
   * Scale values: plain numeric text stays a NUMBER scalar (never `'2'`),
   * percent forms ("2%") stay strings, empty removes the key (QA-B1).
   */
  private setScale(key: "scale-x" | "scale-y", v: string | number | undefined): void {
    if (v === undefined || (typeof v === "string" && v.trim() === "")) {
      removeAliased(this.root(), [key]);
      return;
    }
    if (typeof v === "number") {
      this.setNumber(key, v);
      return;
    }
    const text = v.trim();
    if (/^[-+]?[0-9]+(?:\.[0-9]+)?$/.test(text)) this.setNumber(key, parseFloat(text));
    else this.setString(key, text);
  }
  setScaleX(v: string | number | undefined): void {
    this.setScale("scale-x", v);
  }
  setScaleY(v: string | number | undefined): void {
    this.setScale("scale-y", v);
  }
  setMoveX(v: number): void {
    this.setNumber("move-x", v);
  }
  setMoveY(v: number): void {
    this.setNumber("move-y", v);
  }
  setStartX(v: number): void {
    this.setNumber("start-x", v);
  }
  setStartY(v: number): void {
    this.setNumber("start-y", v);
  }
  setOpacityDelta(v: number): void {
    this.setNumber("opacity-delta", v);
  }
  setRotationDeg(v: number): void {
    this.setNumber("rotation-deg", v);
  }
  setDurationMs(v: number): void {
    this.setNumber("duration-ms", v);
  }
  setInterpolation(v: string): void {
    this.setString("interpolation", v);
  }
}

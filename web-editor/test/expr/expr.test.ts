import { describe, it, expect } from "vitest";
import {
  evaluateExpression,
  ExpressionError,
  substitutePlaceholders,
  resolveNumericValue,
} from "@/lib/expr";

describe("evaluateExpression (plugin grammar: + - * / parens, unary, decimals)", () => {
  it("evaluates the forms found in real files", () => {
    expect(evaluateExpression("1920/2")).toBe(960);
    expect(evaluateExpression("548.0-65")).toBe(483);
    expect(evaluateExpression("(660/100)*36")).toBeCloseTo(237.6, 10);
    expect(evaluateExpression("52-20")).toBe(32);
    expect(evaluateExpression("-1920/2")).toBe(-960);
    expect(evaluateExpression("1920*2")).toBe(3840);
    expect(evaluateExpression("50 + (100 * 3)")).toBe(350);
  });

  it("supports unary operators and plain numbers", () => {
    expect(evaluateExpression("42")).toBe(42);
    expect(evaluateExpression("-42")).toBe(-42);
    expect(evaluateExpression("+42")).toBe(42);
    expect(evaluateExpression("--4")).toBe(4);
    expect(evaluateExpression("3.5")).toBe(3.5);
  });

  it("throws on division by zero (matches plugin)", () => {
    expect(() => evaluateExpression("10/0")).toThrow(ExpressionError);
  });

  it("rejects unsupported syntax (no %, exponent, functions)", () => {
    expect(() => evaluateExpression("10%3")).toThrow(ExpressionError);
    expect(() => evaluateExpression("2^3")).toThrow(ExpressionError);
    expect(() => evaluateExpression("sqrt(4)")).toThrow(ExpressionError);
    expect(() => evaluateExpression("")).toThrow(ExpressionError);
    expect(() => evaluateExpression("(1+2")).toThrow(ExpressionError);
  });
});

describe("substitutePlaceholders (%name% + MIN/MAX/DEFAULT clamps)", () => {
  const resolver = (name: string): string | number | undefined =>
    ({
      player_level_percent: 36,
      player_health: "18.50",
      broken: "N/A",
    })[name];

  it("substitutes simple placeholders", () => {
    expect(substitutePlaceholders("(660/100)*%player_level_percent%", resolver)).toBe(
      "(660/100)*36",
    );
  });

  it("leaves unknown placeholders untouched", () => {
    expect(substitutePlaceholders("%nope%", resolver)).toBe("%nope%");
  });

  it("normalizes %%name%% to %name% first (plugin behavior)", () => {
    expect(substitutePlaceholders("%%player_level_percent%%", resolver)).toBe("36");
  });

  it("applies MIN/MAX clamps and strips trailing zeros", () => {
    expect(
      substitutePlaceholders("%player_health,MIN=0,MAX=10,DEFAULT=5%", resolver),
    ).toBe("10");
    expect(
      substitutePlaceholders("%player_health,MIN=0,MAX=20,DEFAULT=5%", resolver),
    ).toBe("18.5");
  });

  it("uses DEFAULT when the value is not numeric", () => {
    expect(substitutePlaceholders("%broken,MIN=0,MAX=20,DEFAULT=7%", resolver)).toBe("7");
  });

  it("swaps MIN/MAX when reversed and accepts ; separators + spaces", () => {
    expect(
      substitutePlaceholders("%player_health;MAX = 0; MIN = 10;DEFAULT=5%", resolver),
    ).toBe("10");
  });
});

describe("resolveNumericValue (raw field -> number for preview)", () => {
  it("passes through numbers", () => {
    expect(resolveNumericValue(94)).toBe(94);
  });
  it("evaluates expression strings", () => {
    expect(resolveNumericValue("548.0-65")).toBe(483);
  });
  it("substitutes placeholders before evaluating", () => {
    expect(
      resolveNumericValue("(660/100)*%player_level_percent%", () => 36),
    ).toBeCloseTo(237.6, 10);
  });
  it("returns undefined when it cannot resolve", () => {
    expect(resolveNumericValue("%unknown%")).toBeUndefined();
    expect(resolveNumericValue("not a number")).toBeUndefined();
  });
});

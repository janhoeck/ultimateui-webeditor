import { describe, it, expect } from "vitest";
import {
  evaluateExpression,
  ExpressionError,
  isValidNumericInput,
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

describe("isValidNumericInput (QA-A2 property-field validation)", () => {
  it("accepts plain numbers", () => {
    for (const ok of ["0", "94", "-5", "+3", "1.5", "94.0", "1.", ".5"]) {
      expect(isValidNumericInput(ok), ok).toBe(true);
    }
  });
  it("accepts the expression forms found in real files", () => {
    for (const ok of ["548.0-65", "(660/100)*36", "-1920/2", "1920 / 2 - 10"]) {
      expect(isValidNumericInput(ok), ok).toBe(true);
    }
  });
  it("accepts anything carrying a %placeholder% (runtime-resolved)", () => {
    for (const ok of [
      "%papi%",
      "10 * %player_health%",
      "10 * %player_health% MIN=1,MAX=20,DEFAULT=20%",
      "%server_online,MIN=0,MAX=60%",
    ]) {
      expect(isValidNumericInput(ok), ok).toBe(true);
    }
  });
  it("rejects garbage the plugin could not evaluate", () => {
    for (const bad of ["abc", "-", "", "  ", "1.2.3", "1..2", "5/0", "12abc", "(1+2"]) {
      expect(isValidNumericInput(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("QA-C3: trailing MIN/MAX/DEFAULT constraint form (HANDOFF 4.11)", () => {
  const resolver = (name: string) =>
    ({ player_health: 15, over: 25, garbage: "12abc" } as Record<string, number | string>)[
      name
    ];

  it("parses the documented `10 * %x% MIN=1,MAX=20,DEFAULT=20%` form", () => {
    expect(
      resolveNumericValue("10 * %player_health% MIN=1,MAX=20,DEFAULT=20%", resolver),
    ).toBe(150);
  });

  it("clamps to MAX", () => {
    expect(resolveNumericValue("10 * %over% MIN=1,MAX=20,DEFAULT=20%", resolver)).toBe(200);
  });

  it("falls back to DEFAULT for unknown placeholders", () => {
    expect(resolveNumericValue("10 * %unknown% MIN=1,MAX=20,DEFAULT=20%", resolver)).toBe(
      200,
    );
  });

  it("rejects prefix-numeric garbage like Java (DEFAULT wins over '12abc')", () => {
    expect(
      substitutePlaceholders("%garbage,MIN=0,MAX=20,DEFAULT=7%", resolver),
    ).toBe("7");
  });

  it("accepts whitespace as the constraint separator", () => {
    expect(substitutePlaceholders("%player_health MIN=0 MAX=10%", resolver)).toBe("10");
  });
});

describe("QA-C5: non-finite values never reach the canvas", () => {
  it("returns undefined for NaN/Infinity raws", () => {
    expect(resolveNumericValue(NaN)).toBeUndefined();
    expect(resolveNumericValue(Infinity)).toBeUndefined();
    expect(resolveNumericValue(-Infinity)).toBeUndefined();
  });
});

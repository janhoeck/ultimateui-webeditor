import { describe, it, expect } from "vitest";
import { parseUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
import { expandComponents } from "@/lib/model";

const EXAMPLE_COMPONENT = `params:
  example: "Default text"
blocks:
- type: text
  layer: 100
  opacity: 100
  color: ffffff
  align: center
  text: \${example}
  position:
    x: 0
    y: 0
  size:
    width: 125
    height: 125
`;

const LOOP_COMPONENT = `params:
  count: 3
blocks:
- loop: "{count}"
  block:
    type: block
    color: ff0000
    position:
      x: 50 + (100 * {val})
      y: 10
    size:
      width: 80
      height: 20
`;

const CASE_COMPONENT = `params:
  fancy: true
blocks:
- case: "{fancy}"
  true:
  - type: text
    text: Fancy!
  false:
  - type: block
    color: '333333'
`;

function expand(pageYaml: string, components: Record<string, string>) {
  const page = new PageModel(parseUiDocument(pageYaml));
  return expandComponents(page.blocks(), components);
}

describe("expandComponents", () => {
  it("passes plain blocks through untouched", () => {
    const blocks = expand("blocks:\n- type: block\n  color: ffffff\n", {});
    expect(blocks.length).toBe(1);
    expect(blocks[0].type()).toBe("block");
  });

  it("expands a component with default params", () => {
    const blocks = expand("blocks:\n- component: example_component\n", {
      example_component: EXAMPLE_COMPONENT,
    });
    expect(blocks.length).toBe(1);
    expect(blocks[0].type()).toBe("text");
    expect(blocks[0].text()).toBe("Default text");
  });

  it("substitutes invocation params (all three brace syntaxes)", () => {
    const blocks = expand(
      "blocks:\n- component: example_component\n  params:\n    example: Your text\n",
      { example_component: EXAMPLE_COMPONENT.replace("${example}", '"{example}"') },
    );
    expect(blocks[0].text()).toBe("Your text");
  });

  it("supports include and type:component forms", () => {
    const byInclude = expand("blocks:\n- include: example_component\n", {
      example_component: EXAMPLE_COMPONENT,
    });
    expect(byInclude.length).toBe(1);
    const byType = expand("blocks:\n- type: component\n  name: example_component\n", {
      example_component: EXAMPLE_COMPONENT,
    });
    expect(byType.length).toBe(1);
  });

  it("expands loops with the {val} index in expressions", () => {
    const blocks = expand("blocks:\n- component: looped\n", { looped: LOOP_COMPONENT });
    expect(blocks.length).toBe(3);
    expect(blocks.map((b) => b.x())).toEqual([50, 150, 250]);
  });

  it("selects case branches from params", () => {
    const yes = expand("blocks:\n- component: cased\n", { cased: CASE_COMPONENT });
    expect(yes.length).toBe(1);
    expect(yes[0].text()).toBe("Fancy!");
    const no = expand(
      "blocks:\n- component: cased\n  params:\n    fancy: false\n",
      { cased: CASE_COMPONENT },
    );
    expect(no.length).toBe(1);
    expect(no[0].colorHex()).toBe("333333");
  });

  it("skips disabled blocks (enabled: false forms)", () => {
    const blocks = expand(
      "blocks:\n- type: block\n  enabled: off\n- type: text\n  text: kept\n",
      {},
    );
    expect(blocks.length).toBe(1);
    expect(blocks[0].text()).toBe("kept");
  });

  it("renders nothing for unknown components", () => {
    const blocks = expand("blocks:\n- component: missing\n", {});
    expect(blocks.length).toBe(0);
  });
});

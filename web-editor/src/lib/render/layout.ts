import { PlaceholderResolver } from "../expr";
import {
  BlockModel,
  BlockType,
  HudAlignment,
  PageModel,
  expandComponents,
  readAnimation,
  sampleAnimation,
} from "../model";
import { getChild, isScalar } from "../uiyaml";
import { IDENTITY, Mat, multiply, rotationDeg, translation } from "./matrix";

/** Default rotation pivot ratios (GSR:60-61 — ≈ element center). */
export const DEFAULT_PIVOT_X_RATIO = 0.5075;
export const DEFAULT_PIVOT_Y_RATIO = 0.469;

/**
 * A text glyph's visual height relative to its size box (toInternalTextTopY,
 * GSR:1795-1799): fontSize ≈ 0.11667 × box height.
 */
export const TEXT_VISUAL_HEIGHT_RATIO = 0.11667;

/**
 * YAML rotation → CSS rotation sign. The plugin negates the YAML value before
 * building the quaternion (GSR:2543); combined with the HUD's mirrored/y-up
 * screen mapping this comes out clockwise-positive on screen, matching CSS.
 * Flip this single constant if in-game comparison shows the opposite.
 */
export const YAML_TO_CSS_ROTATION_SIGN = 1;

/**
 * Compact `type: image` visuals render +29 X (and +0 Y) from their file box.
 *
 * The plugin's `applyImageLayoutOffsetFormatToLoadedBlocks` (EA:1033-1038, reversed
 * on save EB:3872 — spec A.0/A.8-1) shifts the image group root by +29 X / +248 Y on
 * load. The expanded `<font:uiimages>` glyph tiles are anchored locally so that the
 * leftmost tile sits at `64*image_scale_x*0.4528125 - 29` (≈ -0.02 at the default
 * scale 1, `anchorImageGroupChildrenHorizontallyOnLoad`, EA v1.2.3:1440-1484) — the
 * +29 X root shift therefore shows through visually (net ≈ fileX+28.98), while the
 * +248 Y root shift is cancelled by the vertical tile anchor + uiimages glyph
 * baseline (net ≈ fileY). Verified against the in-game profile.yml screenshot,
 * calibrated on the XP bar block: icon centers measure +28.3..29.4 right of their
 * file box and align with the `align: center` labels at label-box centers
 * (192.8/323.8/456.9 vs 192.8/324.5/456.9 virtual).
 *
 * The web editor is WYSIWYG about it: the element matrix carries the +29, so the
 * drawn art, selection frame, click target and snap rects all coincide. Raw x/y
 * (properties panel, save) stay at the file coordinate — the matrix is derived
 * from them and never written back. Note the in-game *hover hitbox* actually
 * remains at the file box (the plugin subtracts (29, 248) again, GSR:1309-1310,
 * as does its editor outline, overlay:1318-1319); that quirk is deliberately not
 * mirrored here — handles on the art beat hitbox fidelity (user decision
 * 2026-07-03).
 *
 * (The exact net is 29 + (64*image_scale_x*0.4528125 - 29)*s with s the tile
 * render scale; for image_scale_x = 1 — the only case in the sample corpus — the
 * residue is < 0.15 px for any on-screen size, so a constant is faithful.)
 */
export const IMAGE_VISUAL_OFFSET_X = 29;

/**
 * Minecraft ItemDisplay renders items noticeably smaller than their virtual
 * box, horizontally centered but **bottom-anchored** (the plugin shifts item
 * displays up by 0.56×height before the box builder, GSR `var89 -= var54 *
 * 0.56`; the measured on-screen result on the in-game stats_player reference
 * is a 0.547-of-box head, centered, chin exactly at the box bottom — see
 * BlockElementView.ItemContent). Ground truth is PLAYER_HEAD; other items are
 * unverified.
 */
export const ITEM_CONTENT_RATIO = 0.55;

/**
 * Element-local rect of an ItemDisplay's visible content: ITEM_CONTENT_RATIO
 * of the box, horizontally centered, bottom-anchored. Used by the renderer
 * and by the editor's WYSIWYG selection frame / snapping.
 */
export function itemContentRect(el: { width: number; height: number }): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const w = el.width * ITEM_CONTENT_RATIO;
  const h = el.height * ITEM_CONTENT_RATIO;
  return { x: (el.width - w) / 2, y: el.height - h, w, h };
}

export interface RenderElement {
  /** Path key: top-level index, then ".children.<i>" segments. */
  key: string;
  block: BlockModel;
  type: BlockType;
  /** Absolute box size in virtual px (negative sizes folded into mirror*). */
  width: number;
  height: number;
  mirrorX: boolean;
  mirrorY: boolean;
  /** Maps the local (0,0)-(w,h) box into world/canvas space. */
  matrix: Mat;
  /**
   * The parent chain's transform (world <- parent-local). Block x/y live in
   * parent-local space, so drags convert screen deltas through its inverse.
   */
  parentMatrix: Mat;
  /** Own YAML rotation (degrees). */
  rotationDeg: number;
  /** Accumulated YAML rotation including ancestors. */
  totalRotationDeg: number;
  /** Rotation origin offset inside the local box. */
  pivotX: number;
  pivotY: number;
  layer: number;
  opacity255: number;
  /** Effective render alpha (spawn gate, text floor 5, item binary, image tiles opaque). */
  alpha: number;
  /** Runtime-hidden (opacity spawn gate). */
  hidden: boolean;
  /** Editor visibility toggle (visible: false). */
  editorHidden: boolean;
  /** Editor lock flag. */
  locked: boolean;
  colorHex: string | null;
  text?: string;
  unicode?: string;
  font?: string;
  textAlign: "left" | "center" | "right";
  textWrap?: number;
  itemToken?: string;
  imageName?: string;
  hoverImageName?: string;
  hudAligned?: HudAlignment;
  rounded: boolean;
}

function computeAlpha(type: BlockType, opacity255: number, hasItem: boolean): {
  alpha: number;
  hidden: boolean;
} {
  if (type === "image") {
    // Compact images expand to opaque glyph tiles; the stored opacity belongs
    // to the invisible hitbox container (B.4/D).
    return { alpha: 1, hidden: false };
  }
  if (opacity255 <= 0) return { alpha: 0, hidden: true };
  if (type === "hitbox") return { alpha: 0, hidden: true };
  if (hasItem) return { alpha: 1, hidden: false }; // ItemDisplay: binary opacity
  // TextDisplay path clamps to a floor of 5 (HS:345-347).
  return { alpha: Math.max(5, Math.min(255, opacity255)) / 255, hidden: false };
}

function flattenBlock(
  block: BlockModel,
  key: string,
  parentMatrix: Mat,
  parentRotation: number,
  resolve: PlaceholderResolver | undefined,
  animTick: number | undefined,
  out: RenderElement[],
  components?: Record<string, string>,
): void {
  // Animation preview: sample keyframe overrides at the given tick.
  const anim = animTick !== undefined ? readAnimation(block) : undefined;
  const sample = anim ? sampleAnimation(anim, animTick!) : undefined;

  const rawW = sample?.width ?? block.width(resolve);
  const rawH = sample?.height ?? block.height(resolve);
  const width = Math.abs(rawW);
  const height = Math.abs(rawH);
  const rotation = sample?.rotation ?? block.rotation(resolve);
  const pivotX = DEFAULT_PIVOT_X_RATIO * Math.max(1, width);
  const pivotY = DEFAULT_PIVOT_Y_RATIO * Math.max(1, height);

  const type = block.type();
  const local = translation(
    (sample?.x ?? block.x(resolve)) + (sample?.offsetX ?? 0),
    (sample?.y ?? block.y(resolve)) + (sample?.offsetY ?? 0),
  );
  let m = multiply(parentMatrix, local);
  if (rotation !== 0) {
    const cssDeg = YAML_TO_CSS_ROTATION_SIGN * rotation;
    m = multiply(
      m,
      multiply(translation(pivotX, pivotY), multiply(rotationDeg(cssDeg), translation(-pivotX, -pivotY))),
    );
  }
  // Children keep the un-shifted frame: the +29 belongs to the image root's
  // own glyph tiles, not to the coordinate space its children live in.
  const childMatrix = m;
  if (type === "image") m = multiply(m, translation(IMAGE_VISUAL_OFFSET_X, 0));

  // The plugin resolves item tokens only for plain block/item types (QA-C7).
  const itemToken =
    type === "block" || type === "item" ? block.itemToken() : undefined;
  const opacity255 = sample?.opacity ?? block.opacity();
  const { alpha, hidden } = computeAlpha(type, opacity255, itemToken !== undefined);

  const hoverSection = block.section("hover");
  const hoverImage =
    hoverSection?.t === "map"
      ? hoverSection.entries.find((e) => String(e.key.value) === "image")
      : undefined;

  out.push({
    key,
    block,
    type,
    width,
    height,
    mirrorX: rawW < 0,
    mirrorY: rawH < 0,
    matrix: m,
    parentMatrix,
    rotationDeg: rotation,
    totalRotationDeg: parentRotation + rotation,
    pivotX,
    pivotY,
    layer: block.layer(resolve),
    opacity255,
    alpha,
    hidden,
    editorHidden: !block.visible(),
    locked: block.locked(),
    colorHex: block.colorHex(),
    text: block.text(),
    unicode: block.unicode(),
    font: block.font(),
    textAlign: block.textAlign(),
    textWrap: block.textWrap(),
    itemToken,
    imageName: block.imageName(),
    hoverImageName:
      hoverImage && hoverImage.value.t === "scalar"
        ? String(hoverImage.value.value ?? "")
        : undefined,
    hudAligned: block.hudAligned(),
    rounded: type === "rounded" || type === "block_rounded",
  });

  block.children().forEach((child, i) => {
    const childKey = `${key}.children.${i}`;
    if (components && isComponentRef(child)) {
      // Component references nested in children: expand for rendering just
      // like top-level refs (QA-C2) — render-only, so mark them locked.
      expandComponents([child], components).forEach((expanded, j) => {
        const start = out.length;
        flattenBlock(
          expanded,
          `${childKey}:c${j}`,
          childMatrix,
          parentRotation + rotation,
          resolve,
          animTick,
          out,
          components,
        );
        for (let k = start; k < out.length; k++) out[k].locked = true;
      });
      return;
    }
    flattenBlock(child, childKey, childMatrix, parentRotation + rotation, resolve, animTick, out, components);
  });
}

/**
 * Flatten a page's block tree into world-space render elements, sorted by
 * ascending layer (stable: document order breaks ties). Layers are absolute —
 * a child can render behind its parent, matching the plugin where every
 * element is an independent HUD entity.
 */
function isComponentRef(block: BlockModel): boolean {
  const map = block.node;
  if (getChild(map, "component") ?? getChild(map, "include")) return true;
  const type = getChild(map, "type");
  return isScalar(type) && String(type.value ?? "").toLowerCase() === "component";
}

export function flattenPage(
  page: PageModel,
  resolve?: PlaceholderResolver,
  animTick?: number,
  components?: Record<string, string>,
): RenderElement[] {
  const out: RenderElement[] = [];
  page.blocks().forEach((block, i) => {
    if (components && isComponentRef(block)) {
      // Expanded blocks are render-only: the file keeps the compact
      // `component:` reference, so mark them locked (non-editable).
      expandComponents([block], components).forEach((expanded, j) => {
        const start = out.length;
        flattenBlock(expanded, `${i}:c${j}`, IDENTITY, 0, resolve, animTick, out, components);
        for (let k = start; k < out.length; k++) out[k].locked = true;
      });
    } else {
      flattenBlock(block, String(i), IDENTITY, 0, resolve, animTick, out, components);
    }
  });
  return out
    .map((el, i) => [el, i] as const)
    .sort(([a, ai], [b, bi]) => (a.layer !== b.layer ? a.layer - b.layer : ai - bi))
    .map(([el]) => el);
}

import fs from "node:fs";
import path from "node:path";

/** Root of the bundled reference material (golden fixtures). */
export const REFERENCE_DIR = path.resolve(__dirname, "..", "..", "reference");

/** Read a fixture as raw bytes decoded to a JS string (UTF-8, line endings preserved). */
export function readFixture(relPath: string): string {
  return fs.readFileSync(path.join(REFERENCE_DIR, relPath), "utf8");
}

/**
 * Plugin-saved page/effect fixtures. These were emitted by the plugin's own
 * SnakeYAML-based save, so our serializer must reproduce them byte-for-byte.
 */
export const PLUGIN_SAVED_FIXTURES = [
  "examples/stats_scoreboard.yml",
  "examples/stats_display.yml",
  "examples/stats_player.yml",
  "examples/stats_level.yml",
  "examples/transition.yml",
  "examples/Profile/pages/profile.yml",
  "examples/Profile/pages/profile_rtp.yml",
];

/** Hand-authored fixtures (jar resources, effects): must round-trip losslessly in data terms. */
export const HAND_AUTHORED_FIXTURES = [
  "examples/Profile/effects/profile_animation.yml",
  "examples/Profile/effects/profile_animation2.yml",
  "examples/Profile/effects/profile_transform.yml",
  "jar-extract/pages/editor.yml",
  "jar-extract/pages/editor_menu.yml",
  "jar-extract/effects/scale.yml",
  "jar-extract/effects/transform.yml",
  "jar-extract/components/editor_action.yml",
  "jar-extract/components/editor_activepage.yml",
  "jar-extract/components/editor_animation_element.yml",
  "jar-extract/components/editor_dropdown_value.yml",
  "jar-extract/components/editor_info_popup.yml",
  "jar-extract/components/editor_layer.yml",
  "jar-extract/components/editor_manage_file_popup.yml",
  "jar-extract/components/editor_navbar_item.yml",
  "jar-extract/components/editor_popup_file_element.yml",
  "jar-extract/components/editor_popup_image_element.yml",
  "jar-extract/components/editor_preferences_popup.yml",
  "jar-extract/components/editor_save_popup.yml",
  "jar-extract/components/editor_tool.yml",
  "jar-extract/components/editor_value.yml",
  "jar-extract/components/editor_welcome_popup.yml",
];

export const ALL_FIXTURES = [...PLUGIN_SAVED_FIXTURES, ...HAND_AUTHORED_FIXTURES];

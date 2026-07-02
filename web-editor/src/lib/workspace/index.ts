import JSZip from "jszip";

/**
 * A UI package: mirrors the plugin's contents/ folder layout
 * (pages/ + components/ + effects/ + images/), the distribution format
 * used by UltimateUI zips (HANDOFF §2).
 */
export interface WorkspaceFiles {
  pages: Record<string, string>;
  components: Record<string, string>;
  effects: Record<string, string>;
  images: Record<string, ArrayBuffer>;
}

function baseName(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.(yml|yaml|png)$/i, "");
}

/** Import result: the workspace files plus per-entry read failures. */
export type WorkspaceImport = WorkspaceFiles & { errors: string[] };

/** macOS resource forks (__MACOSX/) and hidden dot-files are not content. */
function isJunkEntry(path: string): boolean {
  return path
    .replace(/\\/g, "/")
    .split("/")
    .some((seg) => seg === "__MACOSX" || seg.startsWith("."));
}

/**
 * Import a UI package zip. Folder names are matched anywhere in the path so
 * both `pages/x.yml` and `Profile/pages/x.yml` layouts work; loose root-level
 * .yml files are treated as pages. A single unreadable entry is reported in
 * `errors` instead of aborting the whole import (QA-A4).
 */
export async function importWorkspaceZip(data: ArrayBuffer): Promise<WorkspaceImport> {
  const zip = await JSZip.loadAsync(data);
  const ws: WorkspaceImport = { pages: {}, components: {}, effects: {}, images: {}, errors: [] };
  const jobs: Promise<void>[] = [];
  const fail = (path: string) => (err: unknown) => {
    ws.errors.push(`${path}: ${err instanceof Error ? err.message : String(err)}`);
  };
  zip.forEach((path, entry) => {
    if (entry.dir || isJunkEntry(path)) return;
    const lower = path.toLowerCase();
    const name = baseName(path);
    if (/\.(yml|yaml)$/.test(lower)) {
      const bucket = lower.includes("components/")
        ? ws.components
        : lower.includes("effects/")
          ? ws.effects
          : ws.pages;
      jobs.push(
        entry.async("string").then((text) => {
          bucket[name] = text;
        }, fail(path)),
      );
    } else if (lower.endsWith(".png")) {
      jobs.push(
        entry.async("arraybuffer").then((buf) => {
          ws.images[name] = buf;
        }, fail(path)),
      );
    }
  });
  await Promise.all(jobs);
  return ws;
}

/** Export a workspace as a plugin-compatible contents/ zip. */
export async function exportWorkspaceZip(ws: WorkspaceFiles): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(ws.pages)) zip.file(`pages/${name}.yml`, text);
  for (const [name, text] of Object.entries(ws.components))
    zip.file(`components/${name}.yml`, text);
  for (const [name, text] of Object.entries(ws.effects)) zip.file(`effects/${name}.yml`, text);
  for (const [name, buf] of Object.entries(ws.images)) zip.file(`images/${name}.png`, buf);
  return zip.generateAsync({ type: "arraybuffer" });
}

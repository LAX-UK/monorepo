import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VIEWER_DIR = resolve(SRC, "artwork-viewer");

/** Every relative module a file pulls in at load time: static imports and re-exports, not types. */
function staticImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const found: string[] = [];
  for (const match of source.matchAll(
    /(?:^|\n)\s*(?:import|export)(?!\s+type\b)\b[^;]*?\bfrom\s+["'](\.[^"']+)["']/g,
  )) {
    const spec = match[1] ?? "";
    const base = resolve(dirname(file), spec.replace(/\.js$/, ""));
    for (const candidate of [`${base}.ts`, `${base}.tsx`, resolve(base, "index.ts")]) {
      if (existsSync(candidate)) {
        found.push(candidate);
        break;
      }
    }
  }
  return found;
}

function reachableFrom(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...staticImports(file));
  }
  return seen;
}

describe("the artwork viewer's import boundary", () => {
  it("is never reachable from the package's main index", () => {
    const reached = [...reachableFrom(resolve(SRC, "index.ts"))];
    const leaked = reached.filter((file) => file.startsWith(`${VIEWER_DIR}/`));
    expect(leaked).toEqual([]);
  });

  it("is exported only as the artwork-viewer subpath", () => {
    const manifest = JSON.parse(readFileSync(resolve(SRC, "..", "package.json"), "utf8")) as {
      exports: Record<string, unknown>;
    };
    // The script entry is the subpath; the stylesheet beside it is a separate, script-free export.
    expect(Object.keys(manifest.exports).filter((key) => key.includes("artwork-viewer"))).toEqual([
      "./artwork-viewer.css",
      "./artwork-viewer",
    ]);
    expect(manifest.exports["./artwork-viewer.css"]).toBe(
      "./src/artwork-viewer/artwork-viewer.css",
    );
    expect(manifest.exports["./artwork-viewer"]).toEqual({
      types: "./dist/artwork-viewer/index.d.ts",
      default: "./dist/artwork-viewer/index.js",
    });
  });

  it("reaches the viewer from its entry only through a dynamic import", () => {
    const reached = reachableFrom(resolve(VIEWER_DIR, "index.ts"));
    const heavy = [
      "artwork-viewer.tsx",
      "viewer-stage.tsx",
      "viewer-chrome.tsx",
      "viewer-strip.tsx",
      "use-zoom-pan.ts",
    ];
    for (const name of heavy) expect(reached.has(resolve(VIEWER_DIR, name))).toBe(false);
  });

  it("keeps the page-facing entry free of the viewer's parts", () => {
    const entry = readFileSync(resolve(VIEWER_DIR, "index.ts"), "utf8");
    expect(entry).not.toMatch(
      /export \{[^}]*\bArtworkViewer\b[^}]*\} from "\.\/artwork-viewer\.js"/,
    );
  });
});

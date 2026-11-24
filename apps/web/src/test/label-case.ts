import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Labels are sentence case (TCM-14, CSW-108): no `uppercase` and no caps-style letter spacing
 * (`tracking-wide`/`wider`/`widest`, the `--text-label-caps-tracking` tokens, or a positive em
 * or px literal). The same rule as `@auction/ui`'s kit tests, for Bid web.
 */
const CAPS_CLASS =
  /(?:^|[\s"'`])(?:[a-z-]+:)*(uppercase|tracking-(?:wide|wider|widest)|tracking-\[(?:var\(--text-label-caps[^\]]*|0?\.\d+em|\d+(?:\.\d+)?px)\])(?=[\s"'`]|$)/g;
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAPS_CSS = /text-transform:\s*uppercase|letter-spacing:\s*0?\.\d+em/g;

/** Each element in `root` that still sets capitals or caps tracking, with its text. */
export function elementsWithCapsStyle(root: Element): string[] {
  const found: string[] = [];
  for (const el of [root, ...root.querySelectorAll("[class]")]) {
    const className = el.getAttribute("class") ?? "";
    for (const match of className.matchAll(CAPS_CLASS)) {
      found.push(`<${el.tagName.toLowerCase()}> ${match[1]}: "${el.textContent?.trim()}"`);
    }
  }
  return found;
}

/** Each caps class or declaration in a source file under `apps/web/src`, as `file: match`. */
export function capsStyleInSource(relativePath: string): string[] {
  const text = readFileSync(path.join(SRC, relativePath), "utf8");
  const pattern = relativePath.endsWith(".css") ? CAPS_CSS : CAPS_CLASS;
  return [...text.matchAll(pattern)].map((m) => `${relativePath}: ${(m[1] ?? m[0]).trim()}`);
}

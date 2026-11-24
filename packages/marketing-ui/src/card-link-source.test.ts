import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * The card link's classes are written in this package, so every app that draws these cards must
 * scan it for Tailwind (the lesson from #635): otherwise the layer, the ring and the raised
 * controls render unstyled and a card silently stops opening from its padding.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");

describe("Tailwind @source", () => {
  it.each([
    ["web", "apps/web/src/app/globals.css"],
    ["shop", "apps/shop/src/app/base.css"],
    ["art", "apps/art/src/app/base.css"],
    ["account", "apps/account/src/app/globals.css"],
  ])("%s scans marketing-ui", (_app, file) => {
    const css = readFileSync(join(root, file), "utf8");
    expect(css).toMatch(/@source "[^"]*packages\/marketing-ui\/src\/\*\*\/\*\.\{ts,tsx\}"/);
  });
});

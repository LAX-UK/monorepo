import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const here = dirname(fileURLToPath(import.meta.url));
const lax = (file: string) => resolve(here, "../lax", file);
const branding = (file: string) => resolve(here, "../../../branding/public", file);

/**
 * The kit's stylesheet as the apps build it: Tailwind over the real LAX tokens, radius scale and
 * kit theme, scanning only the named kit files, so every utility a component uses is resolved by
 * the same engine the apps run. For tests that measure a component in Chromium.
 */
export async function compileKitCss(kitFiles: readonly string[]): Promise<string> {
  const input = [
    '@import "tailwindcss";',
    `@import "${branding("brand-primitives.css")}" layer(base);`,
    `@import "${branding("lax-system.css")}" layer(base);`,
    `@import "${lax("theme.css")}";`,
    `@import "${branding("lax-radius.css")}";`,
    ...kitFiles.map((file) => `@source "${lax(file)}";`),
    "@custom-variant dark (&:where(.dark, .dark *));",
  ].join("\n");
  // Tailwind resolves imports from this file's folder; it is never read, so it is not written.
  const from = resolve(here, "kit-css-input.css");
  const result = await postcss([tailwind()]).process(input, { from });
  return result.css;
}

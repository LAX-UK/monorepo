import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The hosted sign-in is LAX Account's page but may not import this package, so it copies the
 * LAX system's text, muted and status colours as literals (`HOSTED_AUTH_TOKENS`). These checks
 * keep the copies equal to lax-system.css (TCM-4, TCM-5).
 */
const system = readFileSync(
  fileURLToPath(new URL("../public/lax-system.css", import.meta.url)),
  "utf8",
);

/** A LAX token's light and dark values: `--lax-x: light-dark(#light, #dark)`. */
function pair(name: string): { light: string; dark: string } {
  const match = system.match(
    new RegExp(`${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`, "i"),
  );
  if (!match?.[1] || !match[2]) throw new Error(`${name} is not a light-dark() pair of hex values`);
  return { light: match[1], dark: match[2] };
}

describe("hosted sign-in palette", () => {
  it("copies the LAX text, muted and status colours exactly", async () => {
    const { HOSTED_AUTH_TOKENS: t } = await import("../../auth/src/hosted-auth/tokens.js");
    expect({
      text: t.text,
      darkText: t.darkText,
      textSecondary: t.textSecondary,
      darkTextSecondary: t.darkTextSecondary,
      errorOnLight: t.errorOnLight,
      errorOnDark: t.errorOnDark,
      successOnLight: t.successOnLight,
      successOnDark: t.successOnDark,
    }).toEqual({
      text: pair("--lax-fg").light,
      darkText: pair("--lax-fg").dark,
      textSecondary: pair("--lax-muted").light,
      darkTextSecondary: pair("--lax-muted").dark,
      // Light: the danger colour. Dark: the danger text tone, as LAX Account maps them.
      errorOnLight: pair("--lax-danger").light,
      errorOnDark: pair("--lax-danger-fg").dark,
      successOnLight: pair("--lax-success-fg").light,
      successOnDark: pair("--lax-success-fg").dark,
    });
  });

  it("copies the LAX info icon colour exactly", async () => {
    const { HOSTED_AUTH_TOKENS: t } = await import("../../auth/src/hosted-auth/tokens.js");
    expect({ light: t.infoDot, dark: t.darkInfoDot }).toEqual(pair("--lax-info-dot"));
  });

  it("copies the LAX disabled tokens exactly", async () => {
    const { HOSTED_AUTH_TOKENS: t } = await import("../../auth/src/hosted-auth/tokens.js");
    expect({
      disabledFg: t.disabledFg,
      darkDisabledFg: t.darkDisabledFg,
      disabledBg: t.disabledBg,
      darkDisabledBg: t.darkDisabledBg,
      disabledBorder: t.disabledBorder,
      darkDisabledBorder: t.darkDisabledBorder,
    }).toEqual({
      disabledFg: pair("--lax-disabled-fg").light,
      darkDisabledFg: pair("--lax-disabled-fg").dark,
      // The kit points the disabled fill and edge at --lax-sunken and --lax-line.
      disabledBg: pair("--lax-sunken").light,
      darkDisabledBg: pair("--lax-sunken").dark,
      disabledBorder: pair("--lax-line").light,
      darkDisabledBorder: pair("--lax-line").dark,
    });
  });
});

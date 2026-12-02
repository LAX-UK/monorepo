/**
 * Design-system consistency rules for client code:
 *
 * 1. The organisation workspace (components/dashboard, app/(client), components/workspace) names
 *    LAX tokens (`text-lax-fg`, `bg-lax-sunken`), never Bid's marketing tokens (`text-on-surface`,
 *    `bg-surface-container-low`). The workspace shell remaps the marketing names to the LAX layer,
 *    so the two render alike; the LAX name says what the surface really is.
 * 2. Client and marketing code imports StatusBadge from `@auction/ui/lax/status-badge`. The older
 *    `@auction/ui/components/status-badge` path stays for the staff tools (admin) only.
 * 3. Arbitrary text sizes (`text-[13px]`) and radii (`rounded-[6px]`) are reported as warnings:
 *    the kit has steps for both (`text-lax-13`, `rounded-lax-control`).
 */

const WORKSPACE_PATHS = ["components/dashboard/", "app/(client)/", "components/workspace/"];
const ADMIN_PATH = /(^|\/)(admin|\(admin\))\//;

const UTILITY = "bg|text|border|ring|divide|outline|decoration|fill|stroke|from|via|to|shadow";
const MARKETING_TOKEN =
  "on-surface-variant|on-surface|surface(?:-[a-z]+)*|outline(?:-[a-z]+)*|primary(?:-[a-z]+)*|on-primary(?:-[a-z]+)*|secondary(?:-[a-z]+)*|on-secondary(?:-[a-z]+)*|tertiary(?:-[a-z]+)*|error(?:-[a-z]+)*|on-error(?:-[a-z]+)*|background|foreground|border-hairline|shell-stroke";
const MARKETING_CLASS = new RegExp(
  `(?<![\\w-])(?:${UTILITY})-(?:${MARKETING_TOKEN})(?![\\w-])(?:/\\d+)?`,
  "g",
);

/**
 * Workspace files that may still name a marketing token, each with the reason. Keyed by the path
 * under apps/web/src. Empty today: every workspace class is on the LAX names.
 * @type {Record<string, string>}
 */
export const WORKSPACE_TOKEN_ALLOWLIST = {};

export function checkWorkspaceTokensSource(rel, text) {
  if (!WORKSPACE_PATHS.some((p) => rel.startsWith(p))) return [];
  if (rel in WORKSPACE_TOKEN_ALLOWLIST) return [];
  const violations = [];
  text.split("\n").forEach((line, i) => {
    for (const match of line.matchAll(MARKETING_CLASS)) {
      violations.push(
        `${rel}:${i + 1}: marketing token class "${match[0]}" in the workspace — use the lax-* name (text-lax-fg, text-lax-muted, bg-lax-surface, bg-lax-sunken, border-lax-line, …)`,
      );
    }
  });
  return violations;
}

const LEGACY_STATUS_BADGE = /["']@auction\/ui\/components\/status-badge["']/;

export function checkLegacyStatusBadgeSource(rel, text) {
  if (ADMIN_PATH.test(rel) || !LEGACY_STATUS_BADGE.test(text)) return [];
  return [
    `${rel}: StatusBadge from '@auction/ui/components/status-badge' — client code imports '@auction/ui/lax/status-badge'`,
  ];
}

const ARBITRARY_TEXT = /(?<![\w-])((?:[a-z0-9-]+:)*)text-\[(\d+(?:\.\d+)?)px\]/g;
const ARBITRARY_RADIUS = /(?<![\w-])((?:[a-z0-9-]+:)*)rounded(?:-[a-z]{1,2})?-\[[^\]\s]+\]/g;

/** Warnings, not failures: arbitrary pixel text sizes and radii in client code. */
export function warnArbitraryScaleSource(rel, text) {
  if (ADMIN_PATH.test(rel)) return [];
  const warnings = [];
  text.split("\n").forEach((line, i) => {
    for (const match of line.matchAll(ARBITRARY_TEXT)) {
      warnings.push(
        `${rel}:${i + 1}: arbitrary text size ${match[0]} — use a text-lax-* step (text-lax-12/13/14/16/18/20/24/28)`,
      );
    }
    for (const match of line.matchAll(ARBITRARY_RADIUS)) {
      warnings.push(
        `${rel}:${i + 1}: arbitrary radius ${match[0]} — use a rounded-lax-* step (badge, control, menu, card, pill)`,
      );
    }
  });
  return warnings;
}

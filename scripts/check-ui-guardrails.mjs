#!/usr/bin/env node
/**
 * UI guardrails for apps/web, apps/art and apps/account — multiline-aware checks.
 * Native form controls are also enforced by apps/web/scripts/check-native-form-controls.mjs (web lint).
 * apps/art follows the Apple model: primitives come from @auction/ui, @auction/marketing-ui, and
 * @auction/branding; the app owns layout, composition, and copy only (docs/DESIGN_SYSTEM.md).
 * apps/account follows the same model, so it gets the same checks.
 * apps/shop-admin (LAX Admin) is staff-only but follows the model too: no raw controls, no direct
 * lucide-react or Radix imports, and uploads go through FileUploadTrigger.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  checkLegacyStatusBadgeSource,
  checkWorkspaceTokensSource,
  warnArbitraryScaleSource,
} from "./design-cleanup-guardrail.mjs";
import { EMPTY_STATE_APPS, checkEmptyStateSource } from "./empty-state-guardrail.mjs";
import { FIELD_ROW_ROOTS, checkFieldRowSource } from "./field-row-guardrail.mjs";
import { FIELD_TEXT_SIZE_APPS, checkFieldTextSizeSource } from "./field-text-size-guardrail.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB_SRC = path.join(ROOT, "apps/web/src");
const ART_SRC = path.join(ROOT, "apps/art/src");
const ACCOUNT_SRC = path.join(ROOT, "apps/account/src");
const SHOP_ADMIN_SRC = path.join(ROOT, "apps/shop-admin/src");
const SKIP_SUFFIX = [".test.ts", ".test.tsx"];
const ALLOWED_FILE_INPUT = new Set([
  "document-upload-field.tsx",
  "image-upload-field.tsx",
  "image-gallery-manager.tsx",
  "org-documents-step-client.tsx",
]);

async function walk(dir, out = []) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) await walk(full, out);
    else if (ent.name.endsWith(".ts") || ent.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

function isSkipped(file) {
  return SKIP_SUFFIX.some((s) => file.endsWith(s));
}

/** Rules shared by every app surface. */
function checkSharedPrimitives(rel, text, violations) {
  if (/<button(?:\s|\/>|>)/.test(text)) {
    violations.push(`${rel}: raw <button> — use Button from '@auction/ui/components/button'`);
  }

  if (/from ["']@radix-ui\//.test(text)) {
    violations.push(`${rel}: direct @radix-ui/* import — use '@auction/ui/components/*'`);
  }

  if (/<(?:select|textarea|progress|details)(?:\s|\/>|>)/.test(text)) {
    violations.push(`${rel}: native HTML control — use @auction/ui components`);
  }

  if (/type="(?:datetime-local|date|time|range|checkbox|radio)"/.test(text)) {
    violations.push(`${rel}: native input type — use @auction/ui pickers/controls`);
  }

  if (/window\.(?:confirm|alert|prompt)\(/.test(text)) {
    violations.push(
      `${rel}: native window dialog — use ConfirmDialog from '@auction/ui/lax/confirm-dialog'`,
    );
  }

  if (/(?:^|[^.\w])(?:confirm|alert|prompt)\(/.test(text)) {
    violations.push(
      `${rel}: native dialog — use ConfirmDialog from '@auction/ui/lax/confirm-dialog'`,
    );
  }
}

function checkWebFile(rel, base, text, violations) {
  checkSharedPrimitives(rel, text, violations);
  violations.push(...checkWorkspaceTokensSource(rel, text));
  violations.push(...checkLegacyStatusBadgeSource(rel, text));

  if (/MaterialIcon|from ["'][^"']*material-icon/.test(text)) {
    violations.push(`${rel}: MaterialIcon removed — use lucide-react`);
  }

  if (/type="file"/.test(text) && !ALLOWED_FILE_INPUT.has(base)) {
    violations.push(`${rel}: type="file" outside approved upload modules`);
  }

  if (rel.startsWith("components/admin/catalog/")) {
    if (/MarketingFilterSheet/.test(text)) {
      violations.push(
        `${rel}: MarketingFilterSheet in admin catalog — use SplitFilterSheet from '@/components/ui/split-filter-sheet'`,
      );
    }
  }

  if (rel.startsWith("app/(marketing)/") && /\bSectionCta\b/.test(text)) {
    violations.push(
      `${rel}: SectionCta in marketing route — use MarketingBidPromoCta or MarketingPromoCta`,
    );
  }

  if (rel.includes("marketing") || rel.includes("sections/home")) {
    if (/>\s*View All\s*</.test(text)) {
      violations.push(`${rel}: use "View all" label via MarketingViewAllLink`);
    }
  }
}

function checkArtFile(rel, _base, text, violations) {
  checkSharedPrimitives(rel, text, violations);
  violations.push(...checkLegacyStatusBadgeSource(rel, text));

  if (/<input(?:\s|\/>|>)/.test(text)) {
    violations.push(`${rel}: raw <input> — use Input from '@auction/ui/components/input'`);
  }

  if (/type="file"/.test(text)) {
    violations.push(`${rel}: type="file" — lax.art has no upload surfaces`);
  }

  if (/from ["']lucide-react["']/.test(text)) {
    violations.push(
      `${rel}: direct lucide-react import — use Marketing*Icon from '@auction/marketing-ui'`,
    );
  }

  if (/from ["']vaul["']/.test(text)) {
    violations.push(
      `${rel}: direct vaul import — use MarketingSideSheet or BottomSheet from shared packages`,
    );
  }

  if (/>\s*View All\s*</.test(text)) {
    violations.push(`${rel}: use "View all" label via MarketingViewAllLink`);
  }
}

function checkAdminFile(rel, _base, text, violations) {
  checkSharedPrimitives(rel, text, violations);

  if (/<input(?:\s|\/>|>)/.test(text)) {
    violations.push(`${rel}: raw <input> — use Input, Checkbox or Switch from '@auction/ui'`);
  }

  if (/from ["']lucide-react["']/.test(text)) {
    violations.push(`${rel}: direct lucide-react import — take icons from '@auction/ui'`);
  }

  if (/from ["']vaul["']/.test(text)) {
    violations.push(`${rel}: direct vaul import — use Sheet or BottomSheet from '@auction/ui'`);
  }
}

const SURFACES = [
  { label: "apps/web/src", src: WEB_SRC, check: checkWebFile },
  { label: "apps/art/src", src: ART_SRC, check: checkArtFile },
  { label: "apps/account/src", src: ACCOUNT_SRC, check: checkArtFile },
  { label: "apps/shop-admin/src", src: SHOP_ADMIN_SRC, check: checkAdminFile },
];

const GOOGLE_FONT_IMPORT = /from ["']next\/font\/google["']|require\(["']next\/font\/google["']\)/;

/**
 * Brand fonts are self-hosted (packages/branding/fonts, loaded with next/font/local). A Google
 * Fonts import makes `next build` fetch fonts.googleapis.com, which fails intermittently in CI.
 */
async function checkNoGoogleFonts() {
  const violations = [];
  for (const ent of await readdir(path.join(ROOT, "apps"), { withFileTypes: true })) {
    const src = path.join(ROOT, "apps", ent.name, "src");
    if (!ent.isDirectory() || !existsSync(src)) continue;
    for (const file of await walk(src)) {
      if (!GOOGLE_FONT_IMPORT.test(await readFile(file, "utf8"))) continue;
      violations.push(
        `${path.relative(ROOT, file)}: next/font/google — self-host with next/font/local (see apps/art/src/app/fonts.ts)`,
      );
    }
  }
  return violations;
}

async function checkEmptyStates() {
  const violations = [];
  for (const app of EMPTY_STATE_APPS) {
    const src = path.join(ROOT, "apps", app, "src");
    if (!existsSync(src)) continue;
    for (const file of (await walk(src)).filter((f) => !isSkipped(f) && f.endsWith(".tsx"))) {
      violations.push(
        ...checkEmptyStateSource(path.relative(ROOT, file), await readFile(file, "utf8")),
      );
    }
  }
  return violations;
}

async function checkFieldTextSizes() {
  const violations = [];
  for (const app of FIELD_TEXT_SIZE_APPS) {
    const src = path.join(ROOT, "apps", app, "src");
    if (!existsSync(src)) continue;
    for (const file of (await walk(src)).filter((f) => !isSkipped(f) && f.endsWith(".tsx"))) {
      violations.push(
        ...checkFieldTextSizeSource(path.relative(ROOT, file), await readFile(file, "utf8")),
      );
    }
  }
  return violations;
}

async function checkFieldRows() {
  const violations = [];
  for (const group of FIELD_ROW_ROOTS) {
    for (const entry of await readdir(path.join(ROOT, group), { withFileTypes: true })) {
      const src = path.join(ROOT, group, entry.name, "src");
      if (!entry.isDirectory() || !existsSync(src)) continue;
      for (const file of (await walk(src)).filter((f) => !isSkipped(f) && f.endsWith(".tsx"))) {
        violations.push(
          ...checkFieldRowSource(path.relative(ROOT, file), await readFile(file, "utf8")),
        );
      }
    }
  }
  return violations;
}

/** Warnings only: arbitrary text sizes and radii in apps/web client code (see design-cleanup-guardrail). */
async function collectScaleWarnings() {
  const warnings = [];
  for (const file of (await walk(WEB_SRC)).filter((f) => !isSkipped(f) && f.endsWith(".tsx"))) {
    warnings.push(
      ...warnArbitraryScaleSource(path.relative(WEB_SRC, file), await readFile(file, "utf8")),
    );
  }
  return warnings;
}

let failed = false;

const scaleWarnings = await collectScaleWarnings();
if (scaleWarnings.length > 0) {
  console.warn(
    `warning: ${scaleWarnings.length} arbitrary text size/radius value(s) in apps/web (new ones fail the kit-adoption ratchet below):\n`,
  );
  for (const w of scaleWarnings) console.warn(`  ${w}`);
  console.warn("");
}

const emptyStateViolations = await checkEmptyStates();
if (emptyStateViolations.length > 0) {
  failed = true;
  console.error("error: empty states must use the shared component and illustration set:\n");
  for (const v of emptyStateViolations) console.error(`  ${v}`);
  console.error("");
}

const fieldTextViolations = await checkFieldTextSizes();
if (fieldTextViolations.length > 0) {
  failed = true;
  console.error("error: client text fields must keep the kit's 16px phone size:\n");
  for (const v of fieldTextViolations) console.error(`  ${v}`);
  console.error("");
}

const fieldRowViolations = await checkFieldRows();
if (fieldRowViolations.length > 0) {
  failed = true;
  console.error("error: fields side by side must use FieldRow so labels and controls align:\n");
  for (const v of fieldRowViolations) console.error(`  ${v}`);
  console.error("");
}

const fontViolations = await checkNoGoogleFonts();
if (fontViolations.length > 0) {
  failed = true;
  console.error("error: Google Fonts imports are not allowed in apps/*/src:\n");
  for (const v of fontViolations) console.error(`  ${v}`);
  console.error("");
}

for (const surface of SURFACES) {
  const files = (await walk(surface.src)).filter((f) => !isSkipped(f));
  const violations = [];
  for (const file of files) {
    const rel = path.relative(surface.src, file);
    const text = await readFile(file, "utf8");
    surface.check(rel, path.basename(file), text, violations);
  }
  if (violations.length > 0) {
    failed = true;
    console.error(`error: UI guardrail violations in ${surface.label}:\n`);
    for (const v of violations) console.error(`  ${v}`);
    console.error("");
  }
}

// Kit-adoption ratchet: counts of hand-built kit elements in every app can only go down.
const kitAdoption = spawnSync(
  process.execPath,
  [path.join(import.meta.dirname, "check-kit-adoption.mjs")],
  { stdio: "inherit" },
);
if (kitAdoption.status !== 0) failed = true;

if (failed) process.exit(1);

console.log("ui guardrails: ok");

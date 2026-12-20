/**
 * Kit-adoption detectors, shared by every app (`apps/*\/src`).
 *
 * Each detector counts one way of hand-building something the LAX kit (`@auction/ui/lax`,
 * `@auction/marketing-ui`, `@auction/staff-ui`) already provides. `check-kit-adoption.mjs` compares
 * the counts with `kit-adoption-baseline.json` and fails when a count goes up, so the numbers can
 * only go down. The detectors are heuristics: they read source text, not types.
 */

/** Finding keys, in the order they are reported, with the message a developer sees. */
export const FINDINGS = {
  buttonVariants: "buttonVariants() outside the kit — use Button, ButtonLink or TextLink",
  handButton:
    "hand-written button classes on a, Link or button — use Button, ButtonLink or TextLink",
  handPill: "hand-rolled pill — use StatusBadge, MappedStatusBadge or Count",
  olderBadgeImport:
    "older badge import — use StatusBadge, MappedStatusBadge or Count from @auction/ui/lax",
  pxText:
    "text-[NNpx] — use a text-lax-* step (text-lax-2xs, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40)",
  pxRadius: "rounded-[Npx] — use a rounded-lax-* step (badge, control, menu, card, pill)",
  paletteColour:
    "Tailwind palette colour (slate-500, red-600 …) — use a lax token (text-lax-muted, bg-lax-danger-bg …)",
  brandScale: "older brand-NNN colour scale — use a lax token (bg-lax-accent, text-lax-fg …)",
  whiteBlack:
    "white/black utility — use a lax token (bg-lax-surface, text-lax-fg, text-lax-on-accent …)",
  rawColour: "raw hex/rgb/hsl colour — use a lax token or a CSS variable",
  localFormat:
    "local money/number formatting — use formatMoney, formatMajorMoney, formatGbpWhole or formatCount",
  spinner: "spinner or 'Loading…' text — use PageSkeleton or Skeleton",
  loadingRoute:
    "loading.tsx does not reach PageSkeleton — render PageSkeleton (or a staff skeleton in admin)",
  olderImport:
    "older @auction/ui/components/* import that has a kit replacement — import the @auction/ui/lax one",
  roleAlert: 'role="alert" / role="status" without Notice — use Notice or NoticeLive',
  formNoSummary:
    "form with 2+ fields and no error summary — use ErrorSummary with useFormErrors (or FormErrorSummary in staff)",
};

export const FINDING_KEYS = Object.keys(FINDINGS);

/**
 * Files exempt by design. Each entry has a reason; keep it short.
 * Matched against the path relative to the repo root (`apps/web/src/...`).
 */
export const EXEMPT_FILES = {
  // Open Graph images render through next/og, which cannot read CSS tokens: literal colours needed.
  "apps/web/src/lib/brand/og-colors.ts": "next/og needs literal colours",
  // Dark-mode audit tool: the white/black classes are the strings it looks for.
  "apps/web/src/lib/theme/audit-dark-mode.ts": "audit tool names the classes it checks for",
  // Dev-only generated test picture for the artwork viewer: picture data, not theme.
  "apps/art/src/app/dev/artwork-viewer/image/picture-svg.ts":
    "dev-only generated test picture, not theme",
  // Frame finish swatches are product data stored in the catalogue, not theme colours.
  "apps/shop-admin/src/server/domain/framing-catalogue.vm.ts":
    "frame finish swatches are product data",
};

/**
 * Rule-scoped exemptions: path -> { finding key -> reason }. Only the named finding is skipped
 * for that path; every other detector still runs there.
 */
export const EXEMPT_RULES = {
  "apps/web/src/components/admin/kit/sheet-artist-menu.tsx": {
    rawColour: "sample pictures on the staff kit page are data, not theme",
  },
};

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const FIXTURE_FILE = /\.fixtures?\.[cm]?[jt]sx?$/;
const OG_IMAGE = /(?:^|\/)opengraph-image\.[jt]sx?$/;
const EXEMPT_DIRS = /(?:^|\/)(?:__tests__|fixtures|__fixtures__|test)\//;

/**
 * Whether a file is outside the ratchet: tests, declaration files, fixtures, Open Graph image
 * modules and the exempt files above.
 * @param {string} repoRel path from the repo root, e.g. `apps/web/src/lib/x.ts`
 */
export function isExempt(repoRel) {
  if (repoRel in EXEMPT_FILES) return true;
  const srcRel = repoRel.replace(/^apps\/[^/]+\/src\//, "");
  return (
    TEST_FILE.test(repoRel) ||
    /\.d\.ts$/.test(repoRel) ||
    FIXTURE_FILE.test(repoRel) ||
    OG_IMAGE.test(repoRel) ||
    EXEMPT_DIRS.test(srcRel)
  );
}

/** Folders of staff tools, where the staff skeletons count as PageSkeleton. */
export function isAdminPath(app, rel) {
  if (app === "shop-admin") return true;
  return /^(?:app\/admin\/|app\/display\/|components\/admin\/|lib\/admin\/|features\/saleroom\/)/.test(
    rel,
  );
}

/** Drops block comments and whole-line or trailing line comments (not the `//` in a URL). */
export function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (_m, pre) => pre);
}

/**
 * The opening tags named in `names`, as `{ name, tag }`, found by scanning with brace and quote
 * depth so `=>` and `>` inside an expression do not end the tag early.
 */
export function openingTags(text, names) {
  const out = [];
  const start = new RegExp(`<(${names.join("|")})(?=[\\s/>])`, "g");
  for (const m of text.matchAll(start)) {
    let i = m.index + m[0].length;
    let depth = 0;
    let quote = "";
    for (; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = "";
        continue;
      }
      if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth <= 0) break;
    }
    out.push({ name: m[1], tag: text.slice(m.index, i + 1), index: m.index });
  }
  return out;
}

const has = (s, re) => re.test(s);

function isHandButton(tag) {
  return (
    has(tag, /(?<![\w-])inline-flex(?![\w-])/) &&
    has(tag, /(?<![\w-])rounded(?:-[\w[\]./]+)?(?![\w-])/) &&
    has(tag, /(?<![\w:-])(?:[a-z0-9-]+:)*px-[\w[\]./]+/) &&
    has(tag, /(?<![\w-])(?:[a-z0-9-]+:)*(?:bg-[\w[\]/(]|border(?![\w-]))/) &&
    has(tag, /(?<![\w-])(?:[a-z0-9-]+:)*(?:h-[\w[\]./]+|min-h-[\w[\]./]+|py-[\w[\]./]+)/)
  );
}

function isHandPill(tag) {
  return (
    has(tag, /(?<![\w-])rounded-full(?![\w-])/) &&
    has(tag, /(?<![\w-])(?:[a-z0-9-]+:)*p[xy]-[\w[\]./]+/) &&
    has(tag, /(?<![\w-])(?:[a-z0-9-]+:)*(?:text-xs|text-\[\d+px\]|text-lax-(?:2xs|12))(?![\w-])/) &&
    has(tag, /(?<![\w-])(?:[a-z0-9-]+:)*bg-[\w[\]/(]/)
  );
}

const COLOUR_UTIL =
  "bg|text|border|ring|ring-offset|divide|outline|decoration|fill|stroke|from|via|to|shadow|accent|caret|placeholder";
const PALETTES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const PALETTE = new RegExp(
  `(?<![\\w-])(?:[a-z0-9-]+:)*(?:${COLOUR_UTIL})-(?:${PALETTES})-\\d{2,3}(?![\\w-])`,
  "g",
);
const BRAND = new RegExp(
  `(?<![\\w-])(?:[a-z0-9-]+:)*(?:${COLOUR_UTIL})-brand-\\d{2,3}(?![\\w-])`,
  "g",
);
const WHITE_BLACK = new RegExp(
  `(?<![\\w-])(?:[a-z0-9-]+:)*(?:${COLOUR_UTIL})-(?:white|black)(?![\\w-])`,
  "g",
);
const HEX =
  /(?<![\w&#/?=.-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])/g;
const FUNC_COLOUR = /(?<![\w-])(?:rgba?|hsla?)\(\s*\d/g;

/** A 3 or 4 digit hex written in a string is a colour; `#add` or `#bad` is more likely an anchor. */
function isColourHex(token) {
  const digits = token.slice(1);
  if (digits.length > 4) return true;
  return /\d/.test(digits) || /^(?:f{3,4}|0{3,4})$/i.test(digits);
}

const LOCAL_FORMAT = [
  /new\s+Intl\.NumberFormat\s*\(/g,
  /\.toLocaleString\s*\(/g,
  /\.toFixed\s*\(\s*[02]\s*\)/g,
  /["'`]£["'`]\s*\+/g,
  /`£\$\{/g,
  /style\s*:\s*["']currency["']/g,
];

const SPINNER = [
  /(?<![\w-])animate-spin(?![\w-])/g,
  /\bLoader2\b/g,
  /<Spinner\b/g,
  /Loading(?:\.\.\.|…)/g,
];
const LOADING_TEXT = SPINNER[SPINNER.length - 1];
const SKELETON_TAGS = [
  "Skeleton",
  "PageSkeleton",
  "ListPageSkeleton",
  "DetailPageSkeleton",
  "FormPageSkeleton",
];

/** `Loading…` written inside a skeleton's own tag (its `label`, read by screen readers). */
function loadingSkeletonLabels(src) {
  let n = 0;
  for (const { tag } of openingTags(src, SKELETON_TAGS)) n += count(tag, LOADING_TEXT);
  return n + srOnlyLoadingAfterSkeleton(src);
}

/**
 * `<Skeleton … /><span className="sr-only">Loading…</span>`: the skeleton's accessible label
 * written as the screen-reader-only text right after it (a placeholder inside a line of text,
 * where `PageSkeleton`'s own `label` does not fit).
 */
const SR_ONLY_AFTER_SKELETON =
  /<Skeleton\b[^>]*\/>\s*<span\b[^>]*(?<![\w-])sr-only(?![\w-])[^>]*>\s*Loading(?:\.\.\.|…)\s*<\/span>/g;
function srOnlyLoadingAfterSkeleton(src) {
  return count(src, SR_ONLY_AFTER_SKELETON);
}

/** Older `@auction/ui/components/*` modules that have a kit replacement. */
export const OLDER_MODULES = new Set([
  "dialog",
  "sheet",
  "bottom-sheet",
  "skeleton",
  "alert",
  "radio-group",
  "badge",
  "status-badge",
  "dot-status-pill",
  "live-badge",
  "lot-auction-type-pill",
  "button",
  "loading-button",
  "input",
  "label",
  "password-input",
  "checkbox",
  "select",
  "tooltip",
  "dropdown-menu",
  "progress",
  "kpi-tile",
  "stat-strip",
  "file-upload-trigger",
  "live-dot",
  "access-denied-state",
]);
const BADGE_MODULES = new Set([
  "badge",
  "status-badge",
  "dot-status-pill",
  "live-badge",
  "lot-auction-type-pill",
]);

/** `from "@auction/ui/components/x"` module names, one per import. */
function olderModuleImports(text) {
  const out = [];
  for (const m of text.matchAll(/\bfrom\s+["']@auction\/ui\/components\/([a-z-]+)["']/g)) {
    if (OLDER_MODULES.has(m[1])) out.push(m[1]);
  }
  // The older Button (and its helper) imported from the package root.
  for (const m of text.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']@auction\/ui["']/g,
  )) {
    for (const n of m[1].split(",")) {
      if (/^(?:type\s+)?(?:Button|buttonVariants)(?:\s+as\s+\w+)?$/.test(n.trim()))
        out.push("button");
    }
  }
  return out;
}

const count = (text, re) => [...text.matchAll(re)].length;

const SKELETON_NAME = /\bPageSkeleton\b/;
const STAFF_SKELETON_NAME =
  /\b(?:ListPageSkeleton|DetailPageSkeleton|FormPageSkeleton|SectionsPageSkeleton)\b/;
const IMPORT_SPEC = /\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
const RESOLVE_EXT = ["", ".tsx", ".ts", "/index.tsx", "/index.ts"];

/** Local module path (relative to the app's src) for an import specifier, or null. */
function localTarget(fromRel, spec) {
  let parts;
  if (spec.startsWith("@/")) parts = spec.slice(2).split("/");
  else if (spec.startsWith(".")) parts = [...fromRel.split("/").slice(0, -1), ...spec.split("/")];
  else return null;
  const out = [];
  for (const p of parts) {
    if (p === "." || p === "") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.join("/");
}

/**
 * Whether a loading route reaches PageSkeleton, following local imports 4 levels deep.
 * @param {string} rel
 * @param {string} text comment-stripped
 * @param {boolean} admin staff skeletons count
 * @param {(rel: string) => string | null} read returns a file's text or null
 */
function reachesSkeleton(rel, text, admin, read) {
  const seen = new Set([rel]);
  let frontier = [[rel, text]];
  for (let depth = 0; depth <= 4 && frontier.length > 0; depth++) {
    const next = [];
    for (const [fileRel, fileText] of frontier) {
      if (SKELETON_NAME.test(fileText) || (admin && STAFF_SKELETON_NAME.test(fileText)))
        return true;
      if (depth === 4) continue;
      for (const m of fileText.matchAll(IMPORT_SPEC)) {
        const target = localTarget(fileRel, m[1]);
        if (!target) continue;
        for (const ext of RESOLVE_EXT) {
          const candidate = `${target}${ext}`;
          if (seen.has(candidate)) continue;
          const body = read(candidate);
          if (body == null) continue;
          seen.add(candidate);
          next.push([candidate, stripComments(body)]);
          break;
        }
      }
    }
    frontier = next;
  }
  return false;
}

const FIELD_TAG = [
  "input",
  "select",
  "textarea",
  "Input",
  "Select",
  "Textarea",
  "Field",
  "TextInput",
  "Checkbox",
  "NativeSelect",
  "MoneyInput",
  "PasswordInput",
];

const HIDDEN_INPUT = /\btype\s*=\s*(?:\{\s*)?["']hidden["']/;

/**
 * Fields in a form: a hidden input is not a field, and a `Field` wrapper with a control inside
 * counts once (as the control), not twice.
 */
function formFieldCount(src) {
  // Fields outside a form (a toolbar select next to a one-field form) are not form fields: count
  // each `<form>…</form>` on its own, and everything outside all forms as one more candidate (a
  // formless dialog), and report the fullest.
  const forms = [...src.matchAll(/<form[\s>][\s\S]*?<\/form>/g)];
  if (forms.length === 0) return countFormFields(src);
  const outside = src.replace(/<form[\s>][\s\S]*?<\/form>/g, " ");
  return Math.max(countFormFields(outside), ...forms.map((m) => countFormFields(m[0])));
}

function countFormFields(src) {
  const tags = openingTags(src, FIELD_TAG).filter((t) => !HIDDEN_INPUT.test(t.tag));
  let n = 0;
  for (const t of tags) {
    if (t.name !== "Field" || t.tag.endsWith("/>")) {
      n++;
      continue;
    }
    // A wrapping Field counts only when no control sits between it and its closing tag.
    const close = src.indexOf("</Field>", t.index);
    const end = close === -1 ? src.length : close;
    const wraps = tags.some(
      (o) => o !== t && o.name !== "Field" && o.index > t.index && o.index < end,
    );
    if (!wraps) n++;
  }
  return n;
}

/**
 * Whether a tag's class is a plain string that always contains the bare `sr-only` class. Variant
 * forms (`sm:sr-only`) and conditional values (`cn(cond && "sr-only")`, ternaries) do not count.
 * @param {string} tag opening tag text
 */
function isAlwaysSrOnly(tag) {
  const m = tag.match(
    /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)\s*\})/,
  );
  const value = m?.slice(1).find((v) => v !== undefined);
  return value?.split(/\s+/).includes("sr-only");
}

/**
 * Counts of each finding for one file.
 * @param {string} rel path relative to the app's `src` folder, e.g. `components/x.tsx`
 * @param {string} text file contents
 * @param {string} app app folder name under `apps/`, e.g. `web`
 * @param {(rel: string) => string | null} [read] reads another file of the same app (for
 *   `loading.tsx` import-following); without it a loading route is judged on its own text
 * @returns {Record<string, number>} only the findings with a count above zero
 */
export function findingsFor(rel, text, app, read = () => null) {
  if (isExempt(`apps/${app}/src/${rel}`)) return {};
  const src = stripComments(text);
  /** @type {Record<string, number>} */
  const found = {};
  const add = (key, n) => {
    if (n > 0) found[key] = (found[key] ?? 0) + n;
  };

  // A `CardLinkCue` is the look of a button on a span that is hidden from assistive technology and
  // takes no pointer events (the card's own link does the work), so `buttonVariants()` there is
  // the documented way to draw it and no `ButtonLink` can stand in: a real link would nest inside
  // the card's link.
  const BUTTON_VARIANTS = /(?<![\w.])buttonVariants\s*\(/g;
  const cueCalls = openingTags(src, ["CardLinkCue"]).reduce(
    (n, { tag }) => n + count(tag, BUTTON_VARIANTS),
    0,
  );
  add("buttonVariants", count(src, BUTTON_VARIANTS) - cueCalls);

  for (const { tag } of openingTags(src, ["a", "Link", "button"])) {
    if (isHandButton(tag)) add("handButton", 1);
  }
  for (const { tag } of openingTags(src, ["span", "div", "p", "li"])) {
    if (isHandPill(tag)) add("handPill", 1);
  }

  const modules = olderModuleImports(src);
  add("olderImport", modules.length);
  add("olderBadgeImport", modules.filter((m) => BADGE_MODULES.has(m)).length);

  add("pxText", count(src, /(?<![\w-])(?:[a-z0-9-]+:)*text-\[\d+(?:\.\d+)?px\]/g));
  add("pxRadius", count(src, /(?<![\w-])(?:[a-z0-9-]+:)*rounded(?:-[a-z]{1,2})?-\[[^\]\s]+\]/g));
  add("paletteColour", count(src, PALETTE));
  add("brandScale", count(src, BRAND));
  add("whiteBlack", count(src, WHITE_BLACK));
  add(
    "rawColour",
    [...src.matchAll(HEX)].filter((m) => isColourHex(m[0])).length + count(src, FUNC_COLOUR),
  );

  for (const re of LOCAL_FORMAT) add("localFormat", count(src, re));
  for (const re of SPINNER) {
    const n = re === LOADING_TEXT ? count(src, re) - loadingSkeletonLabels(src) : count(src, re);
    add("spinner", n);
  }

  if (
    /(?:^|\/)loading\.tsx$/.test(rel) &&
    !reachesSkeleton(rel, src, isAdminPath(app, rel), read)
  ) {
    add("loadingRoute", 1);
  }

  if (!/\bNotice(?:Live)?\b|\bDismissibleNotice\b/.test(src)) {
    const role = /\brole\s*=\s*(?:\{\s*)?["'](?:alert|status)["']/g;
    let srOnly = 0;
    for (const { tag } of openingTags(src, ["[A-Za-z][\\w.]*"])) {
      if (isAlwaysSrOnly(tag)) srOnly += count(tag, role);
    }
    add("roleAlert", count(src, role) - srOnly);
  }

  if (
    /<form[\s>]/.test(src) &&
    !/\b(?:ErrorSummary|FormErrorSummary|useFormErrors|useMarketingFormErrors|MarketingFormErrorSummary)\b/.test(
      src,
    ) &&
    formFieldCount(src) >= 2
  ) {
    add("formNoSummary", 1);
  }

  for (const key of Object.keys(EXEMPT_RULES[`apps/${app}/src/${rel}`] ?? {})) delete found[key];

  return found;
}

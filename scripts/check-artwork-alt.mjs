#!/usr/bin/env node
/**
 * Artwork alt lint: every picture of a work has the one alt text `artworkAlt()` writes, or says
 * why it has none.
 *
 * In the artwork, lot, gallery, viewer and card folders, a JSX `alt` must be one of:
 *   - an `artworkAlt(...)` or `artworkImageAlts(...)` call;
 *   - a value read from a view model built with them, ending in `.alt` or `.imageAlt` (any name ending in Alt)
 *     (or a variable of that name), with no fallback after it;
 *   - the empty string, with a reason written where the next reader will see it:
 *       {/* alt: duplicate of card title *\/}      on the line(s) before the element, or
 *       // alt: duplicate of card title            between the element's attributes.
 * `?? ""`, `|| ""`, a fallback to the title, a template string and a bare title all fail.
 * Empty alt is right only for a duplicate of text next to it, a picture inside a named control
 * or link, a picture behind text, and a mood picture; a work's main picture is never empty.
 *
 * Object props are read too: `alt: ...` in a `{ src, alt }` literal follows the same rule.
 *
 * This is a nudge, not the guard. The guard is the type: a work's picture is a `NamedGalleryImage`
 * whose `alt` is a required string that `toGalleryImages` is given already written, and the page
 * title and media bands take a required `alt`. This lint reads text, so it cannot follow a value
 * through a function; it catches the quick fixes (`?? ""`, `|| title`, a ternary, a bare title).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..");

const SKIP_DIRS = new Set(["node_modules", "dist", ".next", ".turbo", "coverage", "public"]);
const SOURCE_FILE = /\.tsx$/;
const TEST_FILE = /\.(?:test|spec|stories)\.tsx$/;

/** Folder names that hold pictures of works: artwork, lot (and lot-*), gallery, viewer. */
const SCOPE_DIR = /^(?:artworks?|lots?|lot-[a-z-]+|galler(?:y|ies)|viewers?|hang)$/;
/**
 * Files that draw a work, wherever they sit: a gallery or viewer, or a card, list, row, grid or
 * rail of artworks, lots, editions or works. Cards of a sale, an artist or an article are not
 * pictures of a work, so they are not read.
 */
const SCOPE_FILE =
  /(?:^|-)(?:gallery(?!-team)|viewer)|(?:^|-)(?:artworks?|lots?|editions?|works?)(?:-[a-z]+)*?(?:-(?:cards?|lists?|rows?|grid|rail|views?|media|hero)|(?:\.client)?\.tsx$)/;
/** Files that draw a work's picture through another name: the page title bands and the Art story renderer. */
const SCOPE_NAMED =
  /^(?:marketing-page-title|media-title|editorial-block-renderer)(?:\.client)?\.tsx$/;

/** The sale-day photo lightbox shows photographs of the room, not a work. */
const NOT_A_WORK = /^media-lightbox\.tsx$/;

const ALT_CALL = /\b(?:artworkAlt|artworkImageAlts)\(/;
/** A plain read of a view model's field: `alt`, `card.imageAlt`, `image?.alt`. */
const VIEW_MODEL_ALT = /^(?:[A-Za-z_$][\w$]*\??\.)*(?:alt|[A-Za-z]*Alt)$/;
const EMPTY = /^(?:""|''|``)$/;
/** A line of prose in a comment, which may quote `alt=""` without being a picture. */
const COMMENT_LINE = /^\s*(?:\*|\/\/|\/\*)/;
const REASON = /\/\*\s*alt:\s*[A-Za-z]|\/\/\s*alt:\s*[A-Za-z]/;

/** Whether `relPath` (repo-relative, forward slashes) is a file whose pictures this lint reads. */
export function isInScope(relPath) {
  if (!SOURCE_FILE.test(relPath) || TEST_FILE.test(relPath)) return false;
  const parts = relPath.split("/");
  const file = parts[parts.length - 1] ?? "";
  const dirs = parts.slice(0, -1);
  if (NOT_A_WORK.test(file)) return false;
  return dirs.some((dir) => SCOPE_DIR.test(dir)) || SCOPE_FILE.test(file) || SCOPE_NAMED.test(file);
}

/** The text of the `{ ... }` expression opening at `source[open]`, and the index after it. */
function braceExpression(source, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return { text: source.slice(open + 1, i).trim(), end: i + 1 };
    }
  }
  return { text: source.slice(open + 1).trim(), end: source.length };
}

/** Whether a reason comment sits in the element that owns the `alt` at `altIndex`. */
function hasReason(lines, altLine) {
  let start = altLine;
  while (start > 0 && !/<[A-Za-z]/.test(lines[start] ?? "")) start -= 1;
  const from = Math.max(0, start - 1);
  return lines.slice(from, altLine + 1).some((line) => REASON.test(line));
}

/** `expression` with everything inside (), [], {} and quotes blanked, so only its top level is left. */
function topLevel(expression) {
  let depth = 0;
  let quote = null;
  let out = "";
  for (let i = 0; i < expression.length; i += 1) {
    const ch = expression[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
    else if (depth === 0) out += ch;
  }
  return out;
}

/** A fallback beside the value: `?? x`, `|| x`, or `cond ? a : b`, outside any call. */
const FALLBACK = /\?\?|\|\||\?(?!\.)[^?]*:/;

function classify(expression) {
  if (EMPTY.test(expression)) return "empty";
  if (FALLBACK.test(topLevel(expression))) return "fallback";
  if (ALT_CALL.test(expression)) return "ok";
  if (VIEW_MODEL_ALT.test(expression)) return "ok";
  return "other";
}

const MESSAGES = {
  fallback:
    "alt falls back with ?? or ||; use artworkAlt(...) or a view model's alt, never an empty or title fallback",
  other:
    "alt must be artworkAlt(...), a view model's alt or imageAlt, or an empty string with a reason comment",
  unexplained:
    'alt="" needs a reason: {/* alt: duplicate of card title */} before the element, or // alt: ... between its attributes',
};

/** Every `alt` in `source` that breaks the rule, with its 1-based line and what to do. */
export function findAltViolations(source) {
  const lines = source.split("\n");
  const found = [];
  const attribute = /\balt=(?:"([^"]*)"|'([^']*)'|\{)/g;
  for (let match = attribute.exec(source); match; match = attribute.exec(source)) {
    const line = source.slice(0, match.index).split("\n").length;
    if (COMMENT_LINE.test(lines[line - 1] ?? "")) continue;
    let expression;
    if (match[1] !== undefined || match[2] !== undefined) {
      expression = `"${match[1] ?? match[2]}"`;
    } else {
      expression = braceExpression(source, match.index + match[0].length - 1).text;
    }
    const kind = classify(expression);
    if (kind === "ok") continue;
    if (kind === "empty") {
      if (!hasReason(lines, line - 1)) found.push({ line, message: MESSAGES.unexplained });
      continue;
    }
    found.push({ line, message: MESSAGES[kind] });
  }
  return [...found, ...objectPropViolations(source, lines)].sort((a, b) => a.line - b.line);
}

/** The value after `alt:` in an object literal, up to the `,`, `}`, `;` or line end that closes it. */
function objectValue(source, from) {
  let depth = 0;
  let quote = null;
  let end = from;
  for (; end < source.length; end += 1) {
    const ch = source[end];
    if (quote) {
      if (ch === "\\") end += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) break;
      depth -= 1;
    } else if (depth === 0 && (ch === "," || ch === ";" || ch === "\n")) break;
    else if (depth === 0 && (source.startsWith("/*", end) || source.startsWith("//", end))) break;
  }
  return source.slice(from, end).trim();
}

/** A type written in place of a value (`alt: string`), which is a declaration, not a picture. */
const TYPE_ONLY = /^(?:string|undefined|null|never|readonly)\b/;

/** The `{ ... }` text around `index`, or "" when it is not inside one. */
function enclosingObject(source, index) {
  let depth = 0;
  for (let i = index - 1; i >= 0; i -= 1) {
    const ch = source[i];
    if (ch === "}") depth += 1;
    else if (ch === "{") {
      if (depth === 0) return braceExpression(source, i).text;
      depth -= 1;
    }
  }
  return "";
}

/** An object that carries a picture: it has a `src` beside the `alt`. Staff entry rows and metadata do not. */
const HAS_SRC = /(?<![\w$.])src\b/;

function objectPropViolations(source, lines) {
  const found = [];
  const key = /(?<![\w$.?])alt:\s*/g;
  for (let match = key.exec(source); match; match = key.exec(source)) {
    const line = source.slice(0, match.index).split("\n").length;
    const lineStart = source.lastIndexOf("\n", match.index - 1) + 1;
    const before = source.slice(lineStart, match.index);
    if (COMMENT_LINE.test(lines[line - 1] ?? "") || /\/\*|\/\//.test(before)) continue;
    if (!HAS_SRC.test(enclosingObject(source, match.index))) continue;
    const expression = objectValue(source, match.index + match[0].length);
    if (expression === "" || TYPE_ONLY.test(expression)) continue;
    const kind = classify(expression);
    if (kind === "ok") continue;
    if (kind === "empty") {
      const near = lines.slice(Math.max(0, line - 2), line + 1);
      if (!near.some((text) => REASON.test(text))) {
        found.push({ line, message: MESSAGES.unexplained });
      }
      continue;
    }
    found.push({ line, message: MESSAGES[kind] });
  }
  return found;
}

function listFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) listFiles(full, out);
    else out.push(full);
  }
  return out;
}

/** Folders that hold UI, relative to the repository root. */
export const ARTWORK_ALT_ROOTS = [
  "apps/web/src",
  "apps/shop/src",
  "apps/art/src",
  "packages/marketing-ui/src",
];

function main() {
  const violations = [];
  for (const root of ARTWORK_ALT_ROOTS) {
    for (const file of listFiles(join(repoRoot, root))) {
      const rel = relative(repoRoot, file).split(sep).join("/");
      if (!isInScope(rel)) continue;
      for (const hit of findAltViolations(readFileSync(file, "utf8"))) {
        violations.push(`${rel}:${hit.line}  ${hit.message}`);
      }
    }
  }
  if (violations.length > 0) {
    console.error(`Artwork alt text:\n  ${violations.join("\n  ")}`);
    process.exit(1);
  }
  console.log("artwork alt: ok");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();

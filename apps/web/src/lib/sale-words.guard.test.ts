import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { SALE_FORMAT_STAFF_WORDS } from "@auction/domain/sale-staff-words";
import {
  SALE_FORMAT_WORDS,
  SALE_HOW_TO_BID_WORDS,
  SALE_PLATFORM_WORDS,
} from "@auction/domain/sale-words";
import { describe, expect, it } from "vitest";

const REPO = path.resolve(__dirname, "../../../..");

/** Where a format could be worded: every app and package source tree. */
function sourceRoots(): string[] {
  const packages = readdirSync(path.join(REPO, "packages")).map((name) =>
    path.join(REPO, "packages", name, "src"),
  );
  return [path.join(REPO, "apps/web/src"), path.join(REPO, "apps/event/src"), ...packages].filter(
    (dir) => existsSync(dir),
  );
}

/**
 * Single words and short phrases that name many things besides a sale's format (a bid channel, a
 * place, a lot's state), so they are not tied to the table.
 */
const GENERIC_WORDS = new Set(
  ["Online", "Onsite", "Hybrid", "In the room"].flatMap((word) => [word, word.toLowerCase()]),
);

/** Every wording in the two tables that is specific to a format. */
const NEEDLES = [
  ...new Set(
    [...Object.values(SALE_FORMAT_WORDS), ...Object.values(SALE_FORMAT_STAFF_WORDS)].flatMap(
      (words) =>
        Object.entries(words)
          .filter(([role]) => role !== "icon")
          .map(([, value]) => value),
    ),
  ),
  SALE_HOW_TO_BID_WORDS.title,
  SALE_HOW_TO_BID_WORDS.helper,
  SALE_HOW_TO_BID_WORDS.options.online.note,
].filter((word) => !GENERIC_WORDS.has(word));

/**
 * The platform's name, its company and its address are facts a sentence is built from, so they may
 * appear inside longer text; every other role is a whole wording that only the table writes.
 */
const PLATFORM_FACT_ROLES = new Set(["name", "company", "host"]);

/** Every wording in the platform table. */
const PLATFORM_NEEDLES = [
  ...new Set(
    Object.values(SALE_PLATFORM_WORDS).flatMap((words) =>
      Object.entries(words)
        .filter(([role]) => !PLATFORM_FACT_ROLES.has(role))
        .map(([, value]) => value),
    ),
  ),
];

/** The platform's own names, as whole words: a page never types one, it builds from the table. */
const PLATFORM_NAMES = [...new Set(Object.values(SALE_PLATFORM_WORDS).map((words) => words.name))];

/**
 * The platform vocabulary is for the public pages in the web app. Staff screens and the services
 * that sync with the platform word it their own way.
 */
const WEB_SOURCE = path.join(REPO, "apps/web/src");
const STAFF_CODE = /[\\/]admin[\\/]/;

/**
 * Code outside `/admin/` that is still staff-only or never shown: the sync's own screens and
 * actions, the server readers that word their failures for logs, and the legal text.
 */
const NOT_A_SALE_SURFACE = [
  /[\\/]lib[\\/]atg[\\/]/,
  /[\\/]lib[\\/]actions[\\/]admin-/,
  /[\\/]lib[\\/]data[\\/]http[\\/](?:atg\.server|admin-)/,
  // The privacy notice names Auction Technology Group (ATG) as a processor; it is legal text, not a
  // sale surface, and is worded as the notice requires.
  /[\\/]app[\\/]\(marketing\)[\\/]privacy[\\/]/,
];

/** Sample data for previews and fixtures is not a surface of its own. */
const EXEMPT = [/[-.]fixtures?\.tsx?$/];

const TABLE_FILES = [
  "sale-format-words.ts",
  "sale-format-staff-words.ts",
  "sale-platform-words.ts",
  "sale-how-to-bid.ts",
].map((name) => path.join("packages", "domain", "src", name));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name === "dist") return [];
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The word opens a string or template literal, or is the whole text of a JSX element. */
function writesWord(code: string, word: string): boolean {
  const w = escapeRegExp(word);
  return new RegExp(`["'\`]${w}|>\\s*${w}\\s*<`).test(code);
}

/** Files that could word a sale, the shared tables and sample data left out. */
function surfaceFiles(): string[] {
  return sourceRoots()
    .flatMap(sourceFiles)
    .filter((file) => !TABLE_FILES.some((table) => file.endsWith(table)))
    .filter((file) => !EXEMPT.some((pattern) => pattern.test(file)));
}

function offendersIn(files: string[], needles: string[]): string[] {
  return files.flatMap((file) => {
    const code = withoutComments(readFileSync(file, "utf8"));
    return needles
      .filter((word) => writesWord(code, word))
      .map((word) => `${path.relative(REPO, file)}: ${word}`);
  });
}

describe("sale format words (public and staff)", () => {
  it("are written only in the shared table", () => {
    expect(offendersIn(surfaceFiles(), NEEDLES)).toEqual([]);
  });
});

describe("sale platform words (public pages)", () => {
  it("are written only in the shared table, on the public pages", () => {
    const publicFiles = surfaceFiles().filter(
      (file) => file.startsWith(WEB_SOURCE) && !STAFF_CODE.test(file),
    );
    expect(offendersIn(publicFiles, PLATFORM_NEEDLES)).toEqual([]);
  });
});

/** The platform names written as whole words in the code; identifiers such as `ATG_BID_LABEL` are not. */
function platformNamesIn(code: string): string[] {
  return PLATFORM_NAMES.filter((name) => new RegExp(`\\b${escapeRegExp(name)}\\b`).test(code));
}

describe("partner platform names (public pages)", () => {
  const publicFiles = () =>
    surfaceFiles().filter(
      (file) =>
        file.startsWith(WEB_SOURCE) &&
        !STAFF_CODE.test(file) &&
        !NOT_A_SALE_SURFACE.some((pattern) => pattern.test(file)),
    );

  it("are never typed by hand: every public phrase is built from the table's name", () => {
    const offenders = publicFiles().flatMap((file) =>
      platformNamesIn(withoutComments(readFileSync(file, "utf8"))).map(
        (name) => `${path.relative(REPO, file)}: ${name}`,
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("finds a hand-typed phrase, and leaves identifiers and comments alone", () => {
    const [name = ""] = PLATFORM_NAMES;
    expect(platformNamesIn(`const text = "Watch the closing on ${name}";`)).toEqual([name]);
    expect(platformNamesIn(`<p>See results on ${name}</p>`)).toEqual([name]);
    expect(platformNamesIn(`const label = ${name}_BID_LABEL;`)).toEqual([]);
    expect(platformNamesIn(withoutComments(`// Bid on ${name}\nconst a = 1;`))).toEqual([]);
  });
});

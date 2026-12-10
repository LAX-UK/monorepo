import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { SALE_FORMAT_STAFF_WORDS } from "@auction/domain/sale-staff-words";
import { SALE_FORMAT_WORDS, SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";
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
].filter((word) => !GENERIC_WORDS.has(word));

/** Every wording in the platform table. */
const PLATFORM_NEEDLES = [
  ...new Set(
    Object.values(SALE_PLATFORM_WORDS).flatMap((words) =>
      Object.entries(words)
        .filter(([role]) => role !== "name")
        .map(([, value]) => value),
    ),
  ),
];

/**
 * The platform vocabulary is for the public pages in the web app. Staff screens and the services
 * that sync with the platform word it their own way.
 */
const WEB_SOURCE = path.join(REPO, "apps/web/src");
const STAFF_CODE = /[\\/]admin[\\/]/;

/** Sample data for previews and fixtures is not a surface of its own. */
const EXEMPT = [/[-.]fixtures?\.tsx?$/];

const TABLE_FILES = [
  "sale-format-words.ts",
  "sale-format-staff-words.ts",
  "sale-platform-words.ts",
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

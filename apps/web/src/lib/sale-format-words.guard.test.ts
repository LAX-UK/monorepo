import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "..");

/**
 * The words that name a sale's format. They are written in `SALE_FORMAT_WORDS` and nowhere else,
 * so renaming a format is a change to one table.
 */
const FORMAT_WORDS = [
  "In-person",
  "Online, timed",
  "Online and in the room",
  "online and in the room",
  "In the room and online",
  "Hybrid, in the room and online",
  "Live in the saleroom",
  "Online (interactive bidding)",
  "Onsite (read-only marketing)",
  "Hybrid (in-room + live online bidding)",
];

/** Dev preview pages and fixtures sample the words; they are not a surface of their own. */
const EXEMPT = [/\/app\/dev\//, /\.fixture\.tsx?$/];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("sale format words", () => {
  it("are written only in the shared registry", () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => !EXEMPT.some((pattern) => pattern.test(file)))
      .flatMap((file) => {
        const text = readFileSync(file, "utf8");
        return FORMAT_WORDS.filter((word) => text.includes(`"${word}"`)).map(
          (word) => `${path.relative(SRC, file)}: "${word}"`,
        );
      });
    expect(offenders).toEqual([]);
  });
});

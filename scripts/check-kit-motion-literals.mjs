#!/usr/bin/env node
/**
 * Fails on a literal duration or easing in the shared kits: packages/ui, packages/marketing-ui and
 * packages/staff-ui. Use a `--lax-motion-*` / `--lax-ease-*` token, or the Tailwind utilities
 * that read them (`duration-lax-enter`, `ease-lax-emphasize`). Rule: scripts/kit-motion-rule.mjs.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findKitMotionLiterals } from "./kit-motion-rule.mjs";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..");

export const KIT_ROOTS = ["packages/ui/src", "packages/marketing-ui/src", "packages/staff-ui/src"];

const SOURCE_FILE = /\.(?:css|[cm]?[jt]sx?)$/;
const TEST_FILE = /\.(?:test|spec|stories)\.[cm]?[jt]sx?$/;

function listFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listFiles(full, out);
    else if (SOURCE_FILE.test(entry) && !TEST_FILE.test(entry)) out.push(full);
  }
  return out;
}

export function scan(root = repoRoot) {
  const problems = [];
  for (const top of KIT_ROOTS) {
    for (const file of listFiles(join(root, top))) {
      for (const f of findKitMotionLiterals(readFileSync(file, "utf8"))) {
        problems.push(
          `${relative(root, file).split(sep).join("/")}:${f.line} ${f.rule}: ${f.text}`,
        );
      }
    }
  }
  return problems;
}

function main() {
  const problems = scan();
  if (problems.length > 0) {
    console.error(
      `The kits name durations and easings as tokens, never as numbers (docs/design/motion.md):\n  ${problems.join("\n  ")}`,
    );
    process.exit(1);
  }
  console.log("kit motion literals: ok");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const here = path.dirname(new URL(import.meta.url).pathname);

/** Type-only imports and re-exports are erased when the code is built, so they reach nothing. */
const withoutTypeImports = (text: string) =>
  text.replace(/\b(?:import|export) type\b[^;]*?;/gs, "");

/** Every package file reachable from `entry` through relative imports. */
function reach(entry: string, seen = new Set<string>()): string[] {
  if (seen.has(entry)) return [];
  seen.add(entry);
  const text = withoutTypeImports(readFileSync(entry, "utf8"));
  const next = [...text.matchAll(/(?:from|import) "(\.[^"]+)"/g)].flatMap((match) => {
    const base = path.resolve(path.dirname(entry), (match[1] as string).replace(/\.js$/, ""));
    const file = [".tsx", ".ts"]
      .map((ext) => base + ext)
      .find((candidate) => existsSync(candidate));
    return file ? reach(file, seen) : [];
  });
  return [entry, ...next];
}

describe("the server entry (@auction/staff-ui/server)", () => {
  it("reaches no client module in the package, and imports nothing but cn from outside it", () => {
    const files = reach(path.join(here, "server.ts"));
    expect(files.length).toBeGreaterThan(2);
    const clients = files.filter((file) =>
      /^\s*["']use client["']/.test(readFileSync(file, "utf8")),
    );
    expect(clients.map((file) => path.relative(here, file))).toEqual([]);
    const outside = files.flatMap((file) =>
      [
        ...withoutTypeImports(readFileSync(file, "utf8")).matchAll(/from "(@[^"]+|[^."][^"]*)"/g),
      ].map((match) => match[1]),
    );
    // The class helper and the two LAX kit files that import nothing client; never the
    // `@auction/ui/lax` entry, which re-exports client modules, or an icon library.
    expect([...new Set(outside)].sort()).toEqual([
      "@auction/ui/lax/button-variants",
      "@auction/ui/lax/skeleton",
      "@auction/ui/lax/sparkline",
      "@auction/ui/lib/utils",
    ]);
  });

  it("takes its three LAX kit files from files that import no client module and no icons", () => {
    const ui = path.resolve(here, "../../ui/src/lax");
    for (const name of ["button-variants", "skeleton", "sparkline"]) {
      const file = [".tsx", ".ts"]
        .map((ext) => path.join(ui, name + ext))
        .find((candidate) => existsSync(candidate));
      expect(file, name).toBeTruthy();
      const reached = reach(file as string);
      for (const reachedFile of reached) {
        const text = readFileSync(reachedFile, "utf8");
        expect(text, reachedFile).not.toMatch(/^\s*["']use client["']/);
        expect(text, reachedFile).not.toContain('from "lucide-react"');
      }
    }
  });
});

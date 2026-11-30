import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const appRoot = join(__dirname, "..", "..");

/**
 * CI's PR e2e job runs `test:e2e:a11y`, which names its spec files. A spec whose tests are tagged
 * `@a11y` (axe in both themes, the 375px check) is only enforced when it is in that list.
 */
describe("the @a11y e2e run", () => {
  it("includes every spec with @a11y tests", () => {
    const pkg = JSON.parse(readFileSync(join(appRoot, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const script = pkg.scripts["test:e2e:a11y"] ?? "";
    const tagged = readdirSync(join(appRoot, "e2e"))
      .filter((file) => file.endsWith(".spec.ts"))
      .filter((file) => readFileSync(join(appRoot, "e2e", file), "utf8").includes("@a11y"));
    expect(tagged).toContain("code-registry.spec.ts");
    const missing = tagged.filter((file) => !script.split(/\s+/).includes(`e2e/${file}`));
    expect(missing).toEqual([]);
  });
});

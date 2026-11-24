import { describe, expect, it } from "vitest";
import { CODE_HINT, CODE_REGISTRY_KINDS } from "./code-registry.vm";

describe("code registry hints", () => {
  it("tell staff, for every registry, that a code cannot be changed once added", () => {
    for (const kind of CODE_REGISTRY_KINDS) {
      expect(CODE_HINT[kind]).toMatch(/It cannot be changed later\.$/);
    }
  });
});

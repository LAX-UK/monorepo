import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LaxIllustration as Legacy } from "../components/ui/lax-illustration.js";
import { LaxIllustration as FromSubpath, LAX_ILLUSTRATION_NAMES } from "./illustration.js";
import { LaxIllustration as FromBarrel } from "./index.js";

describe("LaxIllustration export", () => {
  it("is one component from the barrel, the subpath and the old path", () => {
    expect(FromBarrel).toBe(Legacy);
    expect(FromSubpath).toBe(Legacy);
    expect(LAX_ILLUSTRATION_NAMES.length).toBeGreaterThan(0);
  });

  it("renders the same markup from either path", () => {
    const name = LAX_ILLUSTRATION_NAMES[0] ?? "frame";
    expect(renderToString(<FromBarrel name={name} />)).toBe(renderToString(<Legacy name={name} />));
  });
});

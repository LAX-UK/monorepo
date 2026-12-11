import { describe, expect, it } from "vitest";
import { cn } from "../lib/utils.js";
import { indicatorItemClass, itemClass } from "./menu.js";

const CLIENT = "in-data-[lax-density=client]";

describe("menu indicator items keep their start inset", () => {
  const merged = cn(itemClass, indicatorItemClass).split(/\s+/);

  it("keeps the staff inset", () => {
    expect(merged).toContain("pl-8");
  });

  it("keeps the client inset after the client padding, so it wins", () => {
    expect(merged).toContain(`${CLIENT}:pl-8`);
    expect(merged.indexOf(`${CLIENT}:pl-8`)).toBeGreaterThan(merged.indexOf(`${CLIENT}:px-3`));
  });

  it("leaves plain items on their density padding", () => {
    const plain = cn(itemClass).split(/\s+/);
    expect(plain).toContain("px-2");
    expect(plain).toContain(`${CLIENT}:px-3`);
    expect(plain).not.toContain("pl-8");
    expect(plain).not.toContain(`${CLIENT}:pl-8`);
  });
});

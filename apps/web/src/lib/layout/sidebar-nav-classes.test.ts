import { describe, expect, it } from "vitest";
import { navBadgeClassName, navBadgeDotClassName } from "./nav-badge-classes";
import { sidebarGroupHeaderClassName, sidebarNavItemClassName } from "./sidebar-nav-classes";

describe("sidebar nav classes", () => {
  it("sets nav rows and group headers on the lax type scale", () => {
    expect(sidebarNavItemClassName()).toContain("text-lax-13");
    expect(sidebarGroupHeaderClassName()).toContain("text-lax-2xs");
    expect(`${sidebarNavItemClassName()} ${sidebarGroupHeaderClassName()}`).not.toMatch(
      /text-\[\d+px\]/,
    );
  });
});

describe("nav badge classes", () => {
  it("uses the lax on-danger token (white in both schemes) for text on solid tones", () => {
    expect(navBadgeClassName("default")).toContain("text-lax-on-danger");
    expect(navBadgeClassName("live")).toContain("text-lax-on-danger");
    expect(navBadgeClassName("default")).not.toContain("text-white");
    expect(navBadgeDotClassName("live")).toContain("bg-live-red");
  });
});

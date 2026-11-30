import { AUTH_LABEL_LINK } from "@/lib/auth/auth-link-classes";
import { sidebarGroupHeaderClassName } from "@/lib/layout/sidebar-nav-classes";
import { capsStyleInSource, elementsWithCapsStyle } from "@/test/label-case";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MobileShellTitle } from "./mobile-shell-title";
import { DensityTweakSection, ThemeTweakSection } from "./tweaks-popover";

vi.mock("next/navigation", () => ({
  usePathname: () => "/onboarding/organisation/step/details",
}));
vi.mock("./density-provider", () => ({
  useDensityToggle: () => ({ density: "comfortable", toggleDensity: vi.fn() }),
  useDashboardDensity: () => ({ setDensity: vi.fn() }),
}));
vi.mock("./theme-toggle", () => ({
  ThemeToggle: () => (
    <button type="button" aria-labelledby="tweaks-theme-label">
      Toggle
    </button>
  ),
}));

/** Bid's shell and navigation chrome (TCM-14, CSW-108). */
const SHELL_SOURCES = [
  "lib/layout/sidebar-nav-classes.ts",
  "lib/auth/auth-link-classes.ts",
  "components/task/task-route-header-title.tsx",
  "components/layout/mobile-shell-title.tsx",
  "components/layout/staff-sidebar-pinned-recents.tsx",
  "components/layout/shell-user-menu.tsx",
  "components/layout/tweaks-popover.tsx",
  "styles/tokens-motion.css",
];

describe("Bid shell and navigation labels are sentence case (TCM-14, CSW-108)", () => {
  it("no shell source sets capitals or caps tracking, including the skip link", () => {
    expect(SHELL_SOURCES.flatMap(capsStyleInSource)).toEqual([]);
  });

  it("the sidebar group header and the compact auth link carry no caps classes", () => {
    const probe = document.createElement("div");
    probe.innerHTML = `<p class="${sidebarGroupHeaderClassName()}">Catalogue</p><a class="${AUTH_LABEL_LINK}">Sign out</a>`;
    expect(elementsWithCapsStyle(probe)).toEqual([]);
  });

  it("the phone title's eyebrow reads as written above the heading", () => {
    const { container } = render(
      <MobileShellTitle
        items={[{ label: "Settings", href: "/settings" }, { label: "Profile" }]}
        model={{
          title: "Profile",
          backHref: "/settings",
          backLabel: "Settings",
          eyebrow: "Settings",
        }}
      />,
    );
    expect(screen.getByText("Settings", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Profile" })).toBeInTheDocument();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });

  it("display settings keep their labelled controls, in sentence case", async () => {
    const { TaskRouteHeaderTitle } = await import("@/components/task/task-route-header-title");
    const { container } = render(
      <>
        <TaskRouteHeaderTitle />
        <DensityTweakSection />
        <ThemeTweakSection />
      </>,
    );
    expect(screen.getByText("Organisation onboarding")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Density" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Dark mode/ })).toBeInTheDocument();
    for (const radio of screen.queryAllByRole("radio")) {
      expect(radio).toHaveAccessibleName();
    }
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });
});

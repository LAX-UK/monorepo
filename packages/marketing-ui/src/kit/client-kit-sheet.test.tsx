import { render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClientKitSheet } from "./client-kit-sheet.js";
import { openToSee } from "./kit-frame.js";
import { SheetChromeFooter, SheetChromeHeader, SheetChromeOverlays } from "./sheet-chrome.js";
import {
  SheetEmptyAndError,
  SheetFormErrors,
  SheetLoading,
  SheetNotices,
} from "./sheet-feedback.js";
import { SheetFilters } from "./sheet-filters.js";
import { SheetFormats } from "./sheet-formats.js";
import { SheetOverlays } from "./sheet-overlays.js";
import { SheetStatusMaps } from "./sheet-status-maps.js";
import { SheetSteps } from "./sheet-steps.js";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

type SectionCase = {
  name: string;
  heading: string;
  states: readonly string[];
  element: ReactElement;
};

const SECTIONS: readonly SectionCase[] = [
  {
    name: "notices",
    heading: "Notice",
    states: ["Tone: info", "Tone: danger", "With an action", "Alert", "Dismissible"],
    element: <SheetNotices />,
  },
  {
    name: "form errors",
    heading: "ErrorSummary and FieldError",
    states: ["Default", "Error", "Disabled", "Read-only", "Error summary"],
    element: <SheetFormErrors />,
  },
  {
    name: "loading",
    heading: "Skeleton and PageSkeleton",
    states: ["Skeleton bars", "Page skeleton: grid", "Page skeleton: table"],
    element: <SheetLoading />,
  },
  {
    name: "empty and error",
    heading: "EmptyState",
    states: ["Empty", "No results", "Error", "Compact"],
    element: <SheetEmptyAndError />,
  },
  {
    name: "status maps",
    heading: "Status badge maps",
    states: ["Shop order", "Art enquiry", "Account verification", "Unknown status"],
    element: <SheetStatusMaps />,
  },
  {
    name: "filters",
    heading: "FilterChips and filter sheet",
    states: [
      "Default and selected",
      "Unavailable (no results)",
      "Pending",
      "Applied filters",
      "Filter sheet, filters on (open to see)",
      "Filter sheet, none on (open to see)",
    ],
    element: <SheetFilters />,
  },
  {
    name: "formats",
    heading: "Money and date formats",
    states: ["Money", "Dates and times"],
    element: <SheetFormats />,
  },
  {
    name: "steps",
    heading: "Step pattern",
    states: ["Ruled steps", "Step card", "Step card, prose only"],
    element: <SheetSteps />,
  },
  {
    name: "overlays",
    heading: "Dialog, Drawer and Menu",
    states: [
      "Dialog (open to see)",
      "Confirm dialog (open to see)",
      "Confirm dialog, loading (open to see)",
      "Drawer (open to see)",
      "Menu (open to see)",
    ],
    element: <SheetOverlays />,
  },
  {
    name: "header",
    heading: "MarketingHeader",
    states: [
      "Signed out, with mega nav and search (open to see)",
      "Signed in",
      "Family bar, current product",
    ],
    element: <SheetChromeHeader />,
  },
  {
    name: "phone menu and account sheet",
    heading: "Phone menu and account sheet",
    states: ["Phone drawer (open to see)", "Account sheet (open to see)"],
    element: <SheetChromeOverlays />,
  },
  {
    name: "footers",
    heading: "Footers",
    states: ["Footer", "Compact footer"],
    element: <SheetChromeFooter />,
  },
];

describe("client kit sections", () => {
  it.each(SECTIONS)("$name renders its heading and every state label", (section) => {
    render(section.element);
    const region = screen.getByRole("region", { name: section.heading });
    expect(within(region).getByRole("heading", { level: 2, name: section.heading })).toBeVisible();
    for (const label of section.states) {
      expect(within(region).getByText(label)).toBeInTheDocument();
    }
  });
});

describe("ClientKitSheet", () => {
  it("shows every section under its own heading, at the client density", () => {
    const { container } = render(<ClientKitSheet />);
    for (const section of SECTIONS) {
      expect(screen.getByRole("region", { name: section.heading })).toBeInTheDocument();
    }
    expect(container.querySelector("[data-lax-density='client']")).not.toBeNull();
  });

  it("labels every closed trigger with (open to see)", () => {
    render(<ClientKitSheet />);
    const labels = screen.getAllByText(/\(open to see\)/);
    expect(labels.length).toBeGreaterThanOrEqual(8);
  });

  it("draws states, not just defaults: disabled, invalid, busy and read-only", () => {
    const { container } = render(<ClientKitSheet />);
    expect(container.querySelector("input[disabled]")).not.toBeNull();
    expect(container.querySelector("input[aria-invalid='true']")).not.toBeNull();
    expect(container.querySelector("input[readonly]")).not.toBeNull();
    expect(container.querySelector("[role='status'][aria-busy='true']")).not.toBeNull();
  });

  it("has one banner per header and no real links out of the sheet", () => {
    const { container } = render(<ClientKitSheet />);
    expect(container.querySelectorAll("header[data-testid^='kit-header-']")).toHaveLength(2);
    for (const anchor of container.querySelectorAll("a[href]")) {
      const href = anchor.getAttribute("href") ?? "";
      expect(href.startsWith("#") || href.startsWith("https://")).toBe(true);
    }
  });
});

describe("openToSee", () => {
  it("adds the closed-trigger suffix", () => {
    expect(openToSee("Dialog")).toBe("Dialog (open to see)");
  });
});

describe("ClientKitSheet accessibility", () => {
  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = render(<ClientKitSheet />);
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      // jsdom has no layout or computed colour; the sheet shows two headers and footers on purpose.
      rules: {
        "color-contrast": { enabled: false },
        "landmark-unique": { enabled: false },
        "landmark-no-duplicate-banner": { enabled: false },
        "landmark-no-duplicate-contentinfo": { enabled: false },
        region: { enabled: false },
      },
    });
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });
});

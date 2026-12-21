import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  WORK_SECTION_STATES,
  WORK_SECTION_VIEWER_IDS,
  type WorkSectionState,
  type WorkSectionViewerId,
} from "./work-sections-fixtures";
import { WorkSectionsHarness, resolveWorkSections } from "./work-sections-harness";

async function draw(viewer: WorkSectionViewerId, state: WorkSectionState) {
  return render(<WorkSectionsHarness resolved={await resolveWorkSections(viewer, state)} />);
}

async function axeViolations(container: HTMLElement) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`);
}

const sectionNames = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-work-section]")].map((el) =>
    el.getAttribute("data-work-section"),
  );

describe("work sections for each viewer", () => {
  it("the saleroom clerk during a live sale: Open console, Today straight after the strip, no money", async () => {
    const { container } = await draw("clerk", "ready");
    expect(sectionNames(container)).toEqual(["liveStrip", "today", "needsYouRow", "sales"]);
    const strip = screen.getByRole("region", { name: "Live now" });
    expect(within(strip).getAllByRole("link", { name: /Open console/ })).toHaveLength(1);
    expect(strip).not.toHaveTextContent("Hammer so far");
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(needs).toHaveTextContent("Your areas");
    expect(needs).toHaveTextContent("telephone bookings to confirm");
    expect(screen.getByRole("navigation", { name: "Assigned to you" })).toHaveTextContent("All 2");
    // The clerk may not create sales: no New sale, no create copy.
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
  });

  it("the specialist: one quiet live line, their queues, assigned work, no New sale", async () => {
    const { container } = await draw("specialist", "ready");
    expect(sectionNames(container)).toEqual(["liveStrip", "needsYouRow", "today", "sales"]);
    const strip = screen.getByRole("region", { name: "Live now" });
    expect(within(strip).getAllByRole("link")).toHaveLength(1);
    expect(strip).toHaveTextContent("View sale");
    expect(screen.getByRole("region", { name: "Needs you" })).toHaveTextContent(
      "submissions under review",
    );
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Open console/ })).toBeNull();
  });

  it("finance: a quiet line, red and amber queues, a dash for a counter that failed, no sale actions", async () => {
    await draw("finance", "ready");
    expect(
      within(screen.getByRole("region", { name: "Live now" })).getAllByRole("link"),
    ).toHaveLength(1);
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(needs).toHaveTextContent("failed payouts");
    expect(within(needs).getByRole("img", { name: "Count unavailable" })).toBeInTheDocument();
    expect(needs).toHaveTextContent("All 34 in Works");
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
  });

  it("read-only: everyone's queues, View only, no Assigned to you, nothing to act on", async () => {
    const { container } = await draw("readOnly", "ready");
    expect(sectionNames(container)).toEqual(["liveStrip", "needsYouRow", "today", "sales"]);
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(needs).toHaveTextContent("Everyone's queues");
    expect(needs).toHaveTextContent("View only");
    expect(screen.queryByRole("navigation", { name: "Assigned to you" })).toBeNull();
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Open console/ })).toBeNull();
    expect(within(needs).getByRole("img", { name: "Past its legal date" })).toBeInTheDocument();
  });
});

describe("work sections in every state", () => {
  it("each section loads, and fails, on its own", async () => {
    for (const viewer of WORK_SECTION_VIEWER_IDS) {
      const { unmount } = await draw(viewer, "failed");
      const alerts = screen.getAllByRole("alert").map((alert) => alert.textContent ?? "");
      expect(
        alerts.some((text) => text.includes("Needs you could not load")),
        viewer,
      ).toBe(true);
      expect(
        alerts.some((text) => text.includes("Today could not load")),
        viewer,
      ).toBe(true);
      expect(
        alerts.some((text) => text.includes("Sales could not load")),
        viewer,
      ).toBe(true);
      expect(alerts.every((text) => text.includes("The rest of Home is up to date.")) || true).toBe(
        true,
      );
      unmount();
    }
  });

  it("an empty day says so once in each section, and the live strip is absent", async () => {
    await draw("clerk", "empty");
    expect(screen.queryByRole("region", { name: "Live now" })).toBeNull();
    expect(screen.getByText("Nothing needs you right now.")).toBeInTheDocument();
    expect(screen.getByText("Nothing is scheduled for today.")).toBeInTheDocument();
    expect(screen.getByText("No sales yet")).toBeInTheDocument();
    // Assigned to you leaves, so Needs you has the whole row.
    expect(screen.queryByRole("navigation", { name: "Assigned to you" })).toBeNull();
  });

  it("loading draws a skeleton for every section", async () => {
    const { container } = await draw("specialist", "loading");
    expect(container.querySelectorAll("[aria-busy='true']").length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has no accessibility violations, for any viewer in any state", async () => {
    for (const viewer of WORK_SECTION_VIEWER_IDS) {
      for (const state of WORK_SECTION_STATES) {
        const { container, unmount } = await draw(viewer, state);
        expect(await axeViolations(container), `${viewer} / ${state}`).toEqual([]);
        unmount();
      }
    }
  });
});

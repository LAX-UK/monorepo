import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { HOME_KIT_ROLES } from "./home-kit-roles";
import {
  HomeWorkKitSheet,
  type ResolvedHomeWorkSheet,
  resolveHomeWorkSheet,
} from "./home-work-kit-sheet";

let sheet: ResolvedHomeWorkSheet;
beforeAll(async () => {
  sheet = await resolveHomeWorkSheet();
});

const draw = () =>
  render(
    <StaffTooltipProvider>
      <HomeWorkKitSheet sheet={sheet} />
    </StaffTooltipProvider>,
  );

const state = (container: HTMLElement, id: string) => {
  const element = container.querySelector<HTMLElement>(`[data-kit-state="${id}"]`);
  if (!element) throw new Error(`No state ${id}`);
  return element;
};

const sectionNames = (element: HTMLElement) =>
  [...element.querySelectorAll("[data-work-section]")].map((el) =>
    el.getAttribute("data-work-section"),
  );

describe("the work sections kit sheet", () => {
  it("draws every role the Home kit names, in ready, empty, loading and failed", () => {
    const { container } = draw();
    for (const role of HOME_KIT_ROLES) {
      for (const id of ["ready", "empty", "loading", "failed"]) {
        expect(state(container, `${role.id}/${id}`), `${role.id}/${id}`).toBeInTheDocument();
      }
    }
    expect(container.querySelectorAll("[data-kit-role]")).toHaveLength(HOME_KIT_ROLES.length + 1);
  });

  it("the saleroom clerk: Open console, Today straight after the strip, no money, no New sale", () => {
    const { container } = draw();
    const ready = state(container, "clerk/ready");
    expect(sectionNames(ready)).toEqual(["liveStrip", "today", "needsYouRow", "sales"]);
    const strip = within(ready).getByRole("region", { name: "Live now" });
    expect(within(strip).getAllByRole("link", { name: /Open console/ })).toHaveLength(1);
    expect(strip).not.toHaveTextContent("Hammer so far");
    expect(within(ready).queryByRole("link", { name: "New sale" })).toBeNull();
  });

  it("the specialist: one quiet live line, their queues, assigned work, no New sale", () => {
    const { container } = draw();
    const ready = state(container, "specialist/ready");
    const strip = within(ready).getByRole("region", { name: "Live now" });
    expect(within(strip).getAllByRole("link")).toHaveLength(1);
    expect(within(ready).getByRole("region", { name: "Needs you" })).toHaveTextContent(
      "submissions under review",
    );
    expect(within(ready).getByRole("navigation", { name: "Assigned to you" })).toBeInTheDocument();
    expect(within(ready).queryByRole("link", { name: "New sale" })).toBeNull();
  });

  it("finance: the quiet line, a dash for a counter that failed, no sale actions", () => {
    const { container } = draw();
    const ready = state(container, "finance/ready");
    expect(within(ready).getByRole("region", { name: "Live now" })).not.toHaveTextContent(
      "Open console",
    );
    expect(
      within(within(ready).getByRole("region", { name: "Needs you" })).getByRole("img", {
        name: "Count unavailable",
      }),
    ).toBeInTheDocument();
  });

  it("read-only: everyone's queues, View only, no Assigned to you, nothing to act on", () => {
    const { container } = draw();
    const ready = state(container, "read-only/ready");
    const needs = within(ready).getByRole("region", { name: "Needs you" });
    expect(needs).toHaveTextContent("Everyone's queues");
    expect(needs).toHaveTextContent("View only");
    expect(within(ready).queryByRole("navigation", { name: "Assigned to you" })).toBeNull();
    expect(within(ready).queryByRole("link", { name: "New sale" })).toBeNull();
    expect(within(ready).queryByRole("link", { name: /Open console/ })).toBeNull();
  });

  it("a role with two staff roles gets the union, each block once", () => {
    const { container } = draw();
    const ready = state(container, "sales-manager-finance/ready");
    expect(sectionNames(ready).filter((name) => name === "sales")).toHaveLength(1);
    expect(within(ready).getByRole("region", { name: "Live now" })).toHaveTextContent(
      "Hammer so far £213k",
    );
    expect(within(ready).getByRole("link", { name: "New sale" })).toBeInTheDocument();
  });

  it("each block fails on its own, saying so at its own height", () => {
    const { container } = draw();
    for (const role of HOME_KIT_ROLES) {
      const failed = state(container, `${role.id}/failed`);
      const alerts = within(failed)
        .getAllByRole("alert")
        .map((alert) => alert.textContent ?? "");
      for (const title of ["Needs you", "Today", "Sales"]) {
        expect(
          alerts.some((text) => text.includes(`${title} could not load`)),
          `${role.id}: ${title}`,
        ).toBe(true);
      }
    }
  });

  it("an empty day says so once in each section, and the live strip is absent", () => {
    const { container } = draw();
    const empty = state(container, "clerk/empty");
    expect(within(empty).queryByRole("region", { name: "Live now" })).toBeNull();
    expect(within(empty).getByText("Nothing needs you right now.")).toBeInTheDocument();
    expect(within(empty).getByText("Nothing is scheduled for today.")).toBeInTheDocument();
    expect(within(empty).getByText("No sales yet")).toBeInTheDocument();
    expect(within(empty).queryByRole("navigation", { name: "Assigned to you" })).toBeNull();
  });

  it("loading draws a skeleton for every section", () => {
    const { container } = draw();
    const loading = state(container, "specialist/loading");
    expect(loading.querySelectorAll("[aria-busy='true']").length).toBeGreaterThanOrEqual(4);
    expect(within(loading).queryByRole("alert")).toBeNull();
  });

  it("shows the single pieces: live strip variants, dash and legal rows, Today and Sales scenarios", () => {
    const { container } = draw();
    expect(
      within(state(container, "live/full")).getAllByRole("link", { name: /Open console/ }),
    ).toHaveLength(2);
    expect(within(state(container, "live/quiet")).getAllByRole("link")).toHaveLength(1);
    expect(state(container, "live/closing-hammer")).toHaveTextContent("Hammer so far £213k");
    expect(state(container, "live/more")).toHaveTextContent("4 more live sales");
    expect(within(state(container, "live/without")).queryByRole("region")).toBeNull();
    const quietFailed = state(container, "live/failed-quiet");
    expect(within(quietFailed).queryByRole("link", { name: "saleroom" })).toBeNull();
    expect(within(quietFailed).getByRole("link", { name: "sales list" })).toBeInTheDocument();

    const needs = state(container, "needs-you/dash-and-legal");
    expect(within(needs).getByRole("img", { name: "Count unavailable" })).toBeInTheDocument();
    expect(within(needs).getByRole("img", { name: "Past its legal date" })).toBeInTheDocument();
    const absent = state(container, "needs-you/assigned-absent");
    expect(within(absent).queryByRole("navigation", { name: "Assigned to you" })).toBeNull();

    expect(state(container, "today/more-than-five")).toHaveTextContent("2 more today");
    expect(state(container, "today/partial-failure")).toHaveTextContent(
      "Some events could not load",
    );
    const filtered = state(container, "sales/department-filter");
    expect(
      within(within(filtered).getByRole("navigation", { name: "Department" }))
        .getByRole("link", { name: /Watches/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(
      within(state(container, "sales/failed-can-create")).getByRole("link", { name: "New sale" }),
    ).toBeInTheDocument();
    expect(
      within(state(container, "sales/failed-read-only")).queryByRole("link", { name: "New sale" }),
    ).toBeNull();
  });

  it("has no accessibility violations, in any role or state", { timeout: 60_000 }, async () => {
    const axe = (await import("axe-core")).default;
    const { container } = draw();
    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
        // The sheet shows each role's page; headings and landmarks repeat on purpose.
        "landmark-unique": { enabled: false },
        region: { enabled: false },
        "page-has-heading-one": { enabled: false },
      },
    });
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`),
    ).toEqual([]);
  });
});

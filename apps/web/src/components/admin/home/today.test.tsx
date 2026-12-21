import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeTodayDto } from "@auction/validators";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Today, toAgendaEvent } from "./today";
import { WORK_SECTIONS_NOW, workSectionLoaders } from "./work-sections-fixtures";
import { HarnessLink } from "./work-sections-harness";

async function todayFor(viewer: "readOnly" | "clerk") {
  const load = await workSectionLoaders(viewer, "ready").today();
  if (load.status !== "ready") throw new Error("fixture");
  return load.data;
}

const draw = (load: Parameters<typeof Today>[0]["load"], retry?: React.ReactNode) =>
  render(<Today load={load} now={WORK_SECTIONS_NOW} Link={HarnessLink as never} retry={retry} />);

describe("Today", () => {
  it("is one timeline in London time with the now marker, past events muted and legal ones labelled", async () => {
    draw(homeReady(await todayFor("readOnly")));
    const region = screen.getByRole("region", { name: "Today" });
    expect(region).toHaveTextContent("London time, GMT");
    expect(region).toHaveTextContent("Now 14:32");
    const items = within(region).getAllByRole("listitem");
    const past = items.filter((item) => item.hasAttribute("data-past"));
    expect(past.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Collections: Mayfair"),
      expect.stringContaining("Coins, Medals and Banknotes opens"),
    ]);
    expect(within(region).getByText("Legal")).toBeInTheDocument();
    expect(region).toHaveTextContent("2 more today");
    expect(
      within(region).getByRole("link", { name: /Data request due: J. Moore/ }),
    ).toHaveAttribute("href", "/admin/compliance/data-requests");
  });

  it("labels a sale event Sale", async () => {
    draw(homeReady(await todayFor("clerk")));
    expect(screen.getAllByText("Sale").length).toBeGreaterThan(0);
  });

  it("maps an event without inventing fields", () => {
    expect(
      toAgendaEvent({
        id: "x",
        at: "2026-12-21T09:00:00Z",
        title: "T",
        kind: "other",
        type: "collections",
      }),
    ).toEqual({ id: "x", at: "2026-12-21T09:00:00Z", title: "T", kind: "other" });
  });

  it("says when nothing is scheduled", async () => {
    const day = await todayFor("clerk");
    draw(homeReady({ ...day, events: [], total: 0 }));
    expect(screen.getByText("Nothing is scheduled for today.")).toBeInTheDocument();
  });

  it("does not claim an empty day when a source could not be read", async () => {
    const day: HomeTodayDto = {
      ...(await todayFor("clerk")),
      events: [],
      total: 0,
      unavailable: ["sales"],
    };
    draw(homeReady(day), <button type="button">Try again</button>);
    expect(screen.getByRole("alert")).toHaveTextContent("Today could not load");
    expect(screen.queryByText("Nothing is scheduled for today.")).toBeNull();
  });

  it("still draws what could be read when one source failed", async () => {
    const day: HomeTodayDto = { ...(await todayFor("clerk")), unavailable: ["collections"] };
    draw(homeReady(day));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("region", { name: "Today" })).toHaveTextContent("Telephone lines open");
  });

  it("fails on its own with Try again, loads as a skeleton, and is absent when refused", () => {
    const { unmount } = draw(HOME_UNAVAILABLE, <button type="button">Try again</button>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Today could not load");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    unmount();
    const loading = draw("loading");
    expect(screen.getByRole("region", { name: "Today" })).toHaveAttribute("aria-busy", "true");
    loading.unmount();
    expect(draw(HOME_FORBIDDEN).container).toBeEmptyDOMElement();
  });
});

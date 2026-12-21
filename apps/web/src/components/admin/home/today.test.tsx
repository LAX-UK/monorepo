import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import { PlainLink } from "@auction/ui/lax/link";
import type { HomeTodayDto } from "@auction/validators";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HOME_KIT_ROLES } from "./home-kit-roles";
import { HOME_FIXTURE_NOW } from "./home-metrics-fixtures";
import { homeTodayFixture } from "./home-summary-fixtures";
import { Today, toAgendaEvent } from "./today";

const role = (id: string) => {
  const found = HOME_KIT_ROLES.find((entry) => entry.id === id);
  if (!found) throw new Error(id);
  return found;
};

const draw = (load: Parameters<typeof Today>[0]["load"], retry?: React.ReactNode) =>
  render(<Today load={load} now={HOME_FIXTURE_NOW} Link={PlainLink} retry={retry} />);

describe("Today", () => {
  it("is one timeline in London time with the now marker, past events muted and legal ones labelled", () => {
    draw(homeReady(homeTodayFixture(role("read-only"))));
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

  it("labels a sale event Sale", () => {
    draw(homeReady(homeTodayFixture(role("clerk"))));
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

  it("says when nothing is scheduled", () => {
    const day = homeTodayFixture(role("clerk"));
    draw(homeReady({ ...day, events: [], total: 0 }));
    expect(screen.getByText("Nothing is scheduled for today.")).toBeInTheDocument();
  });

  it("says nothing is scheduled, with the partial line and Try again, when a source failed on an empty day", () => {
    const day: HomeTodayDto = {
      ...homeTodayFixture(role("clerk")),
      events: [],
      total: 0,
      unavailable: ["sales"],
    };
    draw(homeReady(day), <button type="button">Try again</button>);
    expect(screen.queryByRole("alert")).toBeNull();
    const region = screen.getByRole("region", { name: "Today" });
    expect(region).toHaveTextContent("Nothing is scheduled for today.");
    expect(region).toHaveTextContent("Some events could not load");
    expect(within(region).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("draws what could be read when one source failed, with a muted line and Try again", () => {
    draw(
      homeReady(homeTodayFixture(role("clerk"), { partial: true })),
      <button type="button">Try again</button>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    const region = screen.getByRole("region", { name: "Today" });
    expect(region).toHaveTextContent("Telephone lines open");
    expect(region).toHaveTextContent("Some events could not load");
    expect(within(region).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("says nothing about failures when every source answered", () => {
    draw(homeReady(homeTodayFixture(role("clerk"))), <button type="button">Try again</button>);
    expect(screen.queryByText(/could not load/)).toBeNull();
  });

  it("fails on its own with Try again, and says nothing about a list to open", () => {
    const { unmount } = draw(HOME_UNAVAILABLE, <button type="button">Try again</button>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Today could not load");
    expect(alert).toHaveTextContent("The rest of Home is up to date.");
    // Today has no list, so there is no "open the…" to offer.
    expect(alert).not.toHaveTextContent("open the");
    expect(within(alert).queryByRole("link")).toBeNull();
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    unmount();
    const loading = draw("loading");
    expect(screen.getByRole("region", { name: "Today" })).toHaveAttribute("aria-busy", "true");
    loading.unmount();
    expect(draw(HOME_FORBIDDEN).container).toBeEmptyDOMElement();
  });
});

import { PlainLink } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type AgendaEvent, AgendaTimeline, agendaWindow, nowPosition } from "./agenda-timeline.js";

const NOW = new Date("2026-12-21T14:32:00Z");
const ev = (id: string, at: string, over: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id,
  at: `2026-12-21T${at}:00Z`,
  title: `Event ${id}`,
  ...over,
});

describe("AgendaTimeline", () => {
  it("shows five events and counts the rest, keeping the last two that passed", () => {
    const events = ["08:00", "09:00", "10:00", "15:00", "16:00", "17:00", "18:00", "19:00"].map(
      (t, i) => ev(String(i + 1), t),
    );
    expect(agendaWindow(events, NOW).shown.map((e) => e.id)).toEqual(["2", "3", "4", "5", "6"]);
    render(<AgendaTimeline events={events} now={NOW} Link={PlainLink} />);
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(6); // five events and the marker
    // The earlier event the window leaves out is counted too: 8 events, 5 drawn.
    expect(screen.getByText("3 more today")).toBeInTheDocument();
  });

  it("says the zone, marks past events muted and the next one in 600", () => {
    render(
      <AgendaTimeline
        events={[ev("1", "09:00"), ev("2", "15:00"), ev("3", "17:00")]}
        now={NOW}
        Link={PlainLink}
      />,
    );
    expect(screen.getByText("London time, GMT")).toBeInTheDocument();
    const past = screen.getByText("Event 1").closest("li");
    expect(past).toHaveAttribute("data-past");
    expect(screen.getByText("Event 2").className).toContain("font-semibold");
    expect(screen.getByText("Event 3").className).not.toContain("font-semibold");
    expect(screen.getByText("Event 2").closest("li")).toHaveAttribute("aria-current", "true");
    expect(screen.getByText("Now 14:32")).toBeInTheDocument();
  });

  it("labels legal and sale events, and reds only the legal one", () => {
    const { container } = render(
      <AgendaTimeline
        events={[
          ev("1", "15:00", { kind: "legal" }),
          ev("2", "16:00", { kind: "sale", live: true }),
        ]}
        now={NOW}
        Link={PlainLink}
      />,
    );
    expect(screen.getByText("Legal").className).toContain("danger");
    expect(screen.getByText("Sale").className).not.toContain("danger");
    expect(container.querySelectorAll(".lax-live-dot-pulse")).toHaveLength(1);
    expect(container.querySelector(".lax-live-dot-pulse")?.closest("[data-tone]")).toHaveAttribute(
      "data-tone",
      "live",
    );
  });

  it("links an event that has a destination", () => {
    render(
      <AgendaTimeline events={[ev("1", "15:00", { href: "/x" })]} now={NOW} Link={PlainLink} />,
    );
    expect(screen.getByRole("link", { name: /Event 1/ })).toHaveAttribute("href", "/x");
  });

  it("says when nothing is scheduled", () => {
    render(<AgendaTimeline events={[]} now={NOW} Link={PlainLink} />);
    expect(screen.getByText("Nothing is scheduled for today.")).toBeInTheDocument();
  });

  it("places the marker between the events either side of now", () => {
    const shown = [ev("1", "14:00"), ev("2", "15:00")];
    expect(nowPosition(shown, NOW)).toBeCloseTo(0.267, 2);
    expect(nowPosition(shown, new Date("2026-12-21T13:00:00Z"))).toBe(0);
    expect(nowPosition(shown, new Date("2026-12-21T20:00:00Z"))).toBe(0.75);
  });

  it("fills the window to five from earlier events when few are left, and counts the rest", () => {
    const events = ["06:00", "07:00", "08:00", "09:00", "10:00", "15:00"].map((t, i) =>
      ev(String(i + 1), t),
    );
    const { shown, more } = agendaWindow(events, NOW);
    expect(shown.map((e) => e.id)).toEqual(["2", "3", "4", "5", "6"]);
    expect(more).toBe(1);
    // Everything has passed: the last five, not the last two.
    const done = agendaWindow(events.slice(0, 5), new Date("2026-12-21T20:00:00Z"));
    expect(done.shown.map((e) => e.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(done.more).toBe(0);
    // A short day shows everything.
    expect(agendaWindow(events.slice(0, 3), NOW).shown).toHaveLength(3);
  });

  it("draws a skeleton of the same height as its error, with the title kept", () => {
    const { container, rerender } = render(
      <AgendaTimeline events={[]} now={NOW} Link={PlainLink} state="loading" />,
    );
    expect(screen.getByRole("region", { name: "Today" })).toHaveAttribute("aria-busy", "true");
    const skeletonBody = container.querySelector("[aria-hidden].min-h-34");
    expect(skeletonBody?.className).toContain("max-md:min-h-96");
    rerender(
      <AgendaTimeline
        events={[]}
        now={NOW}
        Link={PlainLink}
        state="error"
        retry={<button type="button">Try again</button>}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("min-h-34");
    expect(alert.className).toContain("max-md:min-h-96");
    expect(alert).toHaveTextContent("Today could not load");
    // Today has no list to open, so the message ends at the reassurance.
    expect(alert).toHaveTextContent("The rest of Home is up to date.");
    expect(alert).not.toHaveTextContent("open the");
    expect(within(alert).queryByRole("link")).toBeNull();
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("draws the events it has with a muted line and Try again when some could not load", () => {
    render(
      <AgendaTimeline
        events={[ev("1", "09:00"), ev("2", "17:00")]}
        now={NOW}
        Link={PlainLink}
        partial
        retry={<button type="button">Try again</button>}
      />,
    );
    const region = screen.getByRole("region", { name: "Today" });
    expect(within(region).getByText(/Some events could not load/)).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(within(region).queryByRole("alert")).toBeNull();
  });

  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = render(
      <AgendaTimeline
        events={[
          ev("1", "09:00"),
          ev("2", "15:00", { kind: "legal", href: "/l" }),
          ev("3", "17:00", { kind: "sale" }),
        ]}
        now={NOW}
        Link={PlainLink}
      />,
    );
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

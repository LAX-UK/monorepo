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
    expect(screen.getByText("2 more today")).toBeInTheDocument();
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
    expect(container.querySelectorAll("[data-live-dot]")).toHaveLength(1);
  });

  it("links an event that has a destination", () => {
    render(
      <AgendaTimeline events={[ev("1", "15:00", { href: "/x" })]} now={NOW} Link={PlainLink} />,
    );
    expect(screen.getByRole("link", { name: /Event 1/ })).toHaveAttribute("href", "/x");
  });

  it("says when nothing is scheduled", () => {
    render(<AgendaTimeline events={[]} now={NOW} Link={PlainLink} />);
    expect(screen.getByText("Nothing scheduled today.")).toBeInTheDocument();
  });

  it("places the marker between the events either side of now", () => {
    const shown = [ev("1", "14:00"), ev("2", "15:00")];
    expect(nowPosition(shown, NOW)).toBeCloseTo(0.267, 2);
    expect(nowPosition(shown, new Date("2026-12-21T13:00:00Z"))).toBe(0);
    expect(nowPosition(shown, new Date("2026-12-21T20:00:00Z"))).toBe(0.75);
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

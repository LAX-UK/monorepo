import type { ClientLaxAuctionsView } from "@/lib/admin/people/client-lax-auctions.vm";
import { pinClock } from "@/test/pin-clock";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClientLaxAuctionsSection } from "./client-lax-auctions-section";

const view = (overrides: Partial<Extract<ClientLaxAuctionsView, { visible: true }>> = {}) =>
  ({
    visible: true,
    recordedFrom: "2026-01-11T00:00:00.000Z",
    joinedVia: false,
    state: "signed_in",
    firstSignedInAt: "2026-01-14T04:53:00.000Z",
    lastSignedInAt: "2026-02-24T19:12:00.000Z",
    ...overrides,
  }) satisfies ClientLaxAuctionsView;

function renderSection(v: ClientLaxAuctionsView) {
  return render(
    <StaffTooltipProvider>
      <ClientLaxAuctionsSection view={v} />
    </StaffTooltipProvider>,
  );
}

pinClock("2026-12-15T12:00:00Z");

describe("ClientLaxAuctionsSection", () => {
  it("shows the first and last sign-in in the one date style, with the start day in the description", () => {
    renderSection(view());
    const section = screen.getByRole("region", { name: "LAX Auctions" });
    expect(within(section).getByText(/Sign-ins through lax account, recorded from/)).toBeVisible();
    expect(within(section).getByText("Sun 11 Jan")).toBeInTheDocument();
    expect(within(section).getByText("First signed in")).toBeInTheDocument();
    expect(within(section).getByText("Wed 14 Jan, 04:53 GMT")).toBeInTheDocument();
    expect(within(section).getByText("Last signed in")).toBeInTheDocument();
    expect(within(section).getByText("Tue 24 Feb, 19:12 GMT")).toBeInTheDocument();
    expect(within(section).queryByText(/finished signing in/)).toBeNull();
  });

  it("shows an account that joined there the same way: the header carries who joined", () => {
    renderSection(view({ joinedVia: true }));
    expect(screen.getByText("Wed 14 Jan, 04:53 GMT")).toBeInTheDocument();
    expect(screen.queryByText(/via LAX Auctions/)).toBeNull();
  });

  it("joined but not finished: Not yet, the note, and no Last row", () => {
    renderSection(
      view({
        joinedVia: true,
        state: "joined_not_finished",
        firstSignedInAt: null,
        lastSignedInAt: null,
      }),
    );
    expect(screen.getByText("First signed in")).toBeInTheDocument();
    expect(screen.getByText("Not yet")).toBeInTheDocument();
    expect(
      screen.getByText("They haven't finished signing in to LAX Auctions."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Last signed in")).toBeNull();
    // The note is part of the "Not yet" row's value, not a paragraph under the list.
    const note = screen.getByText("They haven't finished signing in to LAX Auctions.");
    expect(note.parentElement).toBe(screen.getByText("Not yet"));
  });

  it("no record: the empty state, with a level 3 heading", () => {
    renderSection(view({ state: "none", firstSignedInAt: null, lastSignedInAt: null }));
    expect(
      screen.getByRole("heading", { level: 3, name: "No LAX Auctions sign-in" }),
    ).toBeVisible();
    expect(screen.getByText("No sign-in since recording started.")).toBeInTheDocument();
    expect(screen.queryByText("First signed in")).toBeNull();
    expect(screen.queryByText("Not yet")).toBeNull();
  });

  it("renders nothing before recording has started", () => {
    const { container } = renderSection({ visible: false });
    expect(container).toBeEmptyDOMElement();
  });
});

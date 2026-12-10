import type { LiveCardBidding } from "@/lib/home-sections/live-card-action";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const viewers = vi.hoisted(() => ({ byId: {} as Record<string, string> }));
const fetchCoverViewer = vi.hoisted(() => vi.fn());
vi.mock("@/lib/marketing-cover/cover-viewer.client", () => ({ fetchCoverViewer }));

import { HomeLiveCardAction } from "./home-live-card-action";

beforeEach(() => {
  fetchCoverViewer.mockImplementation(async (id: string) => viewers.byId[id] ?? "anonymous");
});

afterEach(() => {
  cleanup();
  fetchCoverViewer.mockReset();
  viewers.byId = {};
});

const web: LiveCardBidding = { kind: "web", registerHref: "/sales/a#register-to-bid" };
const props = { saleId: "a", title: "Sale a", bidding: web, canParticipate: true };

describe("HomeLiveCardAction", () => {
  it("offers Register to bid to a visitor, as a text link to the sale's register section", () => {
    render(<HomeLiveCardAction {...props} signedIn={false} />);
    const link = screen.getByRole("link", { name: /Register to bid/ });
    expect(link).toHaveAttribute("href", "/sales/a#register-to-bid");
    expect(link.className).not.toContain("bg-lax-");
    expect(fetchCoverViewer).not.toHaveBeenCalled();
  });

  it("offers it to a signed-in buyer who is not registered, once the registration is read", async () => {
    render(<HomeLiveCardAction {...props} signedIn />);
    await waitFor(() => expect(fetchCoverViewer).toHaveBeenCalledWith("a", expect.anything()));
    expect(screen.getByRole("link", { name: /Register to bid/ })).toBeTruthy();
  });

  it.each([
    ["approved", "You’re registered"],
    ["pending", "Registration pending"],
  ])("shows a %s buyer's own status in place of the link", async (status, text) => {
    viewers.byId = { a: status };
    const { container } = render(<HomeLiveCardAction {...props} signedIn />);
    await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
    expect(screen.queryByRole("link")).toBeNull();
    // A quiet line with a dot, not a check icon.
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("[data-live-card-status] [aria-hidden='true']")).toBeTruthy();
  });

  it("offers nothing after a declined registration", async () => {
    viewers.byId = { a: "declined" };
    const { container } = render(<HomeLiveCardAction {...props} signedIn />);
    await waitFor(() => expect(fetchCoverViewer).toHaveBeenCalled());
    await Promise.resolve();
    expect(container.textContent).toBe("");
  });

  it("offers staff nothing, and does not read a registration for them", () => {
    const { container } = render(<HomeLiveCardAction {...props} signedIn canParticipate={false} />);
    expect(container.textContent).toBe("");
    expect(fetchCoverViewer).not.toHaveBeenCalled();
  });

  it("sends a sale run on ATG to ATG, with no registration read", () => {
    render(
      <HomeLiveCardAction
        {...props}
        bidding={{ kind: "atg", href: "https://auctions.example/s", label: "Bid on ATG" }}
        signedIn
      />,
    );
    expect(screen.getByRole("link", { name: /Bid on ATG/ })).toHaveAttribute(
      "href",
      "https://auctions.example/s",
    );
    expect(fetchCoverViewer).not.toHaveBeenCalled();
  });

  it("offers an in-room-only sale nothing", () => {
    const { container } = render(
      <HomeLiveCardAction {...props} bidding={{ kind: "in-room" }} signedIn={false} />,
    );
    expect(container.textContent).toBe("");
  });
});

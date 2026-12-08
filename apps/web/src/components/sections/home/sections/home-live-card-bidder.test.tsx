import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const viewers = vi.hoisted(() => ({ byId: {} as Record<string, string> }));
vi.mock("@/lib/marketing-cover/cover-viewer.client", () => ({
  fetchCoverViewer: async (id: string) => viewers.byId[id] ?? "anonymous",
}));

import { HomeLiveCardBidder } from "./home-live-card-bidder";

afterEach(() => {
  cleanup();
  viewers.byId = {};
});

const props = { saleId: "a", title: "Sale a", registerHref: "/register" };

describe("HomeLiveCardBidder", () => {
  it("offers Register to bid to a visitor", () => {
    render(<HomeLiveCardBidder {...props} signedIn={false} />);
    expect(screen.getByRole("link", { name: /Register to bid/ })).toHaveAttribute(
      "href",
      "/register",
    );
  });

  it("offers it to a signed-in buyer who is not registered", async () => {
    render(<HomeLiveCardBidder {...props} signedIn />);
    await Promise.resolve();
    expect(screen.getByRole("link", { name: /Register to bid/ })).toBeTruthy();
  });

  it("shows the bidder's line instead once they are registered or pending", async () => {
    for (const status of ["approved", "pending"]) {
      viewers.byId = { a: status };
      const { unmount } = render(<HomeLiveCardBidder {...props} signedIn />);
      await waitFor(() => expect(screen.getByText("You’re registered for this sale")).toBeTruthy());
      expect(screen.queryByRole("link", { name: /Register to bid/ })).toBeNull();
      unmount();
    }
  });
});

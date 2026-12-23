/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type * as React from "react";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);

type Screen = () => React.ReactNode;

const ROUTES: Array<[string, string, () => Promise<{ default: Screen }>]> = [
  ["/bids", "Loading bids", () => import("@/app/(client)/bids/(list)/loading")],
  ["/collection", "Loading the collection", () => import("@/app/(client)/collection/loading")],
  ["/home", "Loading Home", () => import("@/app/(client)/home/loading")],
  [
    "/notifications",
    "Loading your notifications",
    () => import("@/app/(client)/notifications/loading"),
  ],
  [
    "/organisations/invitations",
    "Loading your invitations",
    () => import("@/app/(client)/organisations/invitations/loading"),
  ],
  ["/organisations", "Loading your accounts", () => import("@/app/(client)/organisations/loading")],
  ["/purchases", "Loading your purchases", () => import("@/app/(client)/purchases/(list)/loading")],
  [
    "/purchases/collect",
    "Loading collection times",
    () => import("@/app/(client)/purchases/collect/loading"),
  ],
  [
    "/purchases/pay",
    "Working out your payment",
    () => import("@/app/(client)/purchases/pay/loading"),
  ],
  [
    "/selling/consignments",
    "Loading your consignments",
    () => import("@/app/(client)/selling/consignments/loading"),
  ],
  [
    "/selling/payouts",
    "Loading your sales and payouts",
    () => import("@/app/(client)/selling/payouts/loading"),
  ],
  ["/settings", "Loading your settings", () => import("@/app/(client)/settings/loading")],
  [
    "/watching",
    "Loading the lots you’re watching",
    () => import("@/app/(client)/watching/loading"),
  ],
];

describe("account loading screens", () => {
  it.each(ROUTES)(
    "%s is one named busy status of hidden placeholders",
    async (_route, label, load) => {
      const { default: Loading } = await load();
      render(Loading());
      const statuses = screen.getAllByRole("status");
      expect(statuses).toHaveLength(1);
      expect(statuses[0]).toHaveAttribute("aria-busy", "true");
      expect(statuses[0]).toHaveTextContent(label);
      expect(document.body.innerHTML).not.toContain("bg-surface-container-high");
      expect(document.body.querySelectorAll(".lax-skeleton:not(.lax-bar)")).toHaveLength(0);
    },
  );

  it.each([
    ["Pay", () => import("@/app/(client)/purchases/pay/loading")],
    ["Book a collection", () => import("@/app/(client)/purchases/collect/loading")],
  ])("shows the %s title outside the busy status, so it is read at once", async (title, load) => {
    const { default: Loading } = await load();
    render(Loading());
    const heading = screen.getByRole("heading", { level: 1, name: title });
    expect(heading.closest("[role='status']")).toBeNull();
  });
});

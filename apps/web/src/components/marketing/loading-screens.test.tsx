/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/preferences/skeleton-view.server", () => ({
  readSkeletonView: async (_key: string, fallback: string) => fallback,
}));

afterEach(cleanup);

type Screen = () => React.ReactNode | Promise<React.ReactNode>;

const ROUTES: Array<[string, string, () => Promise<{ default: Screen }>]> = [
  ["/about", "Loading", () => import("@/app/(marketing)/about/loading")],
  ["/alerts", "Loading", () => import("@/app/(marketing)/alerts/loading")],
  [
    "/artist/[slug]/[id]",
    "Loading artist",
    () => import("@/app/(marketing)/artist/[slug]/[id]/loading"),
  ],
  ["/artists", "Loading artists", () => import("@/app/(marketing)/artists/loading")],
  ["/buy", "Loading", () => import("@/app/(marketing)/buy/loading")],
  ["/contact", "Loading", () => import("@/app/(marketing)/contact/loading")],
  ["/cookies", "Loading", () => import("@/app/(marketing)/cookies/loading")],
  [
    "/departments/[slug]",
    "Loading department",
    () => import("@/app/(marketing)/departments/[slug]/loading"),
  ],
  ["/faq", "Loading", () => import("@/app/(marketing)/faq/loading")],
  ["/legal", "Loading", () => import("@/app/(marketing)/legal/loading")],
  ["/press", "Loading press centre", () => import("@/app/(marketing)/press/loading")],
  ["/privacy", "Loading", () => import("@/app/(marketing)/privacy/loading")],
  ["/results", "Loading results", () => import("@/app/(marketing)/results/loading")],
  ["/sales", "Loading sales", () => import("@/app/(marketing)/sales/(index)/loading")],
  [
    "/sales/[slug]/[id]",
    "Loading sale catalogue",
    () => import("@/app/(marketing)/sales/[slug]/[id]/loading"),
  ],
  ["/search", "Loading search", () => import("@/app/(marketing)/search/loading")],
  ["/sell", "Loading", () => import("@/app/(marketing)/sell/loading")],
  ["/shipping", "Loading", () => import("@/app/(marketing)/shipping/loading")],
  ["/terms", "Loading", () => import("@/app/(marketing)/terms/loading")],
  ["/unsubscribe", "Loading", () => import("@/app/(marketing)/unsubscribe/loading")],
];

describe("public loading screens", () => {
  it.each(ROUTES)(
    "%s is one named busy status of hidden placeholders",
    async (_route, label, load) => {
      const { default: Loading } = await load();
      render(await (Loading as () => Promise<React.ReactNode>)());
      const statuses = screen.getAllByRole("status");
      expect(statuses).toHaveLength(1);
      expect(statuses[0]).toHaveAttribute("aria-busy", "true");
      expect(statuses[0]).toHaveTextContent(label);
      const placeholders = statuses[0]?.querySelectorAll(".lax-skeleton") ?? [];
      expect(placeholders.length).toBeGreaterThan(0);
      for (const placeholder of placeholders) {
        expect(placeholder.closest("[aria-hidden='true']")).not.toBeNull();
      }
    },
  );

  it("keeps the policy list reachable while the document loads", async () => {
    const { default: Loading } = await import("@/app/(marketing)/privacy/loading");
    render(<Loading />);
    const nav = screen.getByRole("navigation", { name: "Policies and information" });
    expect(nav.closest("[role='status']")).toBeNull();
    expect(nav.querySelectorAll("a").length).toBeGreaterThan(1);
  });
});

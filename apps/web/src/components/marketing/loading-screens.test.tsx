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
  ["/about", "Loading about", () => import("@/app/(marketing)/about/loading")],
  ["/alerts", "Loading alerts", () => import("@/app/(marketing)/alerts/loading")],
  [
    "/artist/[slug]/[id]",
    "Loading artist",
    () => import("@/app/(marketing)/artist/[slug]/[id]/loading"),
  ],
  ["/artists", "Loading artists", () => import("@/app/(marketing)/artists/loading")],
  ["/buy", "Loading buying guide", () => import("@/app/(marketing)/buy/loading")],
  ["/contact", "Loading contact", () => import("@/app/(marketing)/contact/loading")],
  ["/cookies", "Loading cookies", () => import("@/app/(marketing)/cookies/loading")],
  [
    "/departments/[slug]",
    "Loading department",
    () => import("@/app/(marketing)/departments/[slug]/loading"),
  ],
  ["/faq", "Loading FAQ", () => import("@/app/(marketing)/faq/loading")],
  ["/legal", "Loading legal", () => import("@/app/(marketing)/legal/loading")],
  ["/press", "Loading press centre", () => import("@/app/(marketing)/press/loading")],
  ["/privacy", "Loading privacy policy", () => import("@/app/(marketing)/privacy/loading")],
  ["/results", "Loading results", () => import("@/app/(marketing)/results/loading")],
  ["/sales", "Loading sales", () => import("@/app/(marketing)/sales/(index)/loading")],
  [
    "/sales/[slug]/[id]",
    "Loading sale catalogue",
    () => import("@/app/(marketing)/sales/[slug]/[id]/loading"),
  ],
  ["/search", "Loading search", () => import("@/app/(marketing)/search/loading")],
  ["/sell", "Loading sell", () => import("@/app/(marketing)/sell/loading")],
  ["/shipping", "Loading shipping", () => import("@/app/(marketing)/shipping/loading")],
  ["/terms", "Loading terms", () => import("@/app/(marketing)/terms/loading")],
  ["/unsubscribe", "Loading unsubscribe", () => import("@/app/(marketing)/unsubscribe/loading")],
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
      expect(document.body.innerHTML).not.toContain("bg-surface-container-high");
      expect(document.body.querySelectorAll(".lax-skeleton:not(.lax-bar)")).toHaveLength(0);
      const placeholders = statuses[0]?.querySelectorAll(".lax-skeleton") ?? [];
      expect(placeholders.length).toBeGreaterThan(0);
      for (const placeholder of placeholders) {
        expect(placeholder.closest("[aria-hidden='true']")).not.toBeNull();
      }
    },
  );

  it("hides the sales hero placeholders from assistive technology", async () => {
    const { default: Loading } = await import("@/app/(marketing)/sales/(index)/loading");
    render(await (Loading as () => Promise<React.ReactNode>)());
    for (const list of document.querySelectorAll("ul")) {
      if (list.closest("[role='status']")) continue;
      expect(list.closest("[aria-hidden='true']")).not.toBeNull();
    }
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("frames the results rows as cards", async () => {
    const { default: Loading } = await import("@/app/(marketing)/results/loading");
    render(await (Loading as unknown as Screen)());
    const rows = screen.getByRole("status").querySelectorAll("li");
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.className).toContain("border-lax-line");
  });

  it("keeps the policy list reachable while the document loads", async () => {
    const { default: Loading } = await import("@/app/(marketing)/privacy/loading");
    render(<Loading />);
    const nav = screen.getByRole("navigation", { name: "Policies and information" });
    expect(nav.closest("[role='status']")).toBeNull();
    expect(nav.querySelectorAll("a").length).toBeGreaterThan(1);
  });
});

import { PageCoversStaffList } from "@/components/admin/page-covers/page-covers-staff-list";
import { toPageCoverRows } from "@/lib/admin/page-covers/page-covers-list.vm";
import type { AdminPageCover } from "@auction/types";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/admin/settings/page-pictures",
  useSearchParams: () => new URLSearchParams(),
}));

const sell: AdminPageCover = {
  pageKey: "sell",
  imageKey: "pages/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.4, y: 0.5 },
  phoneCrop: null,
  look: "photo",
  creditLotId: null,
  alt: null,
  updatedAt: "2026-12-11T10:00:00.000Z",
  updatedBy: "user-1",
};

const list = (props: Partial<Parameters<typeof PageCoversStaffList>[0]> = {}) =>
  render(
    <PageCoversStaffList rows={toPageCoverRows({ sell })} loadError={null} canEdit {...props} />,
  );

describe("PageCoversStaffList", () => {
  afterEach(cleanup);

  it("lists the three pages and what each shows", () => {
    list();
    const table = screen.getByRole("grid");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0] as HTMLElement).getByText("Sell")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("Photo cover")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("3000 × 1500px")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("Shows a plain title")).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText("Private sales")).toBeInTheDocument();
  });

  it("opens each page's own form", () => {
    list();
    const link = screen.getAllByRole("link").find((a) => a.textContent?.includes("About"));
    expect(link?.getAttribute("href")).toBe("/admin/settings/page-pictures/about");
  });

  it("says when the pictures could not load, with a way to try again", () => {
    list({ rows: [], loadError: "lax bid did not answer. Try again in a moment." });
    expect(screen.getByText("lax bid did not answer. Try again in a moment.")).toBeVisible();
    expect(screen.getByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });

  it("is view-only for staff who cannot edit", () => {
    list({ canEdit: false });
    expect(screen.getByText(/View only/)).toBeInTheDocument();
  });
});

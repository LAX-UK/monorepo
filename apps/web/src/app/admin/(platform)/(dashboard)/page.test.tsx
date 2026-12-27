import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));
vi.mock("@/components/admin/home/home-screen", () => ({
  HOME_DESCRIPTION: "The house at a glance.",
  HomeScreen: (props: { searchParams: Record<string, unknown> }) => (
    <p>{`home:${JSON.stringify(props.searchParams)}`}</p>
  ),
}));
vi.mock("./actions", () => ({ refreshHomeBlock: async () => ({ status: "gone" }) }));
vi.mock("@/components/admin/personal-dashboard/personal-dashboard-screen", () => {
  throw new Error("Home must not render the personal dashboard: that is Works.");
});

import AdminHomePage, { metadata } from "./page";

beforeEach(() => {
  redirect.mockClear();
});

describe("/admin (Home)", () => {
  it("is named Home in its tab", () => {
    expect(metadata.title).toBe("Home");
  });

  it("renders the new Home, handing it the URL's query", async () => {
    render(
      await AdminHomePage({
        searchParams: Promise.resolve({ period: "7d", dept: "watches-clocks" }),
      }),
    );
    expect(screen.getByText('home:{"period":"7d","dept":"watches-clocks"}')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["item", "payment:1", "/admin/works?item=payment%3A1"],
    ["area", "finance", "/admin/works?area=finance"],
    ["assignment", "mine", "/admin/works?assignment=mine"],
  ])("redirects ?%s= to Works with the query kept", async (key, value, to) => {
    await expect(
      AdminHomePage({ searchParams: Promise.resolve({ [key]: value }) }),
    ).rejects.toThrow(`NEXT_REDIRECT:${to}`);
    expect(redirect).toHaveBeenCalledWith(to);
  });

  it("keeps Home on its own period, department and Sales filter", async () => {
    render(
      await AdminHomePage({
        searchParams: Promise.resolve({ period: "90d", salesDept: "motor-cars" }),
      }),
    );
    expect(redirect).not.toHaveBeenCalled();
  });

  it("keeps the impersonation warning on Home", async () => {
    render(
      await AdminHomePage({ searchParams: Promise.resolve({ impersonation_end_warning: "1" }) }),
    );
    expect(redirect).not.toHaveBeenCalled();
  });
});

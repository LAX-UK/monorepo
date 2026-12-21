import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));
vi.mock("@/components/admin/personal-dashboard/personal-dashboard-screen", () => ({
  PersonalDashboardScreen: (props: { name: string; returnTo: string }) => (
    <p>{`screen:${props.name}:${props.returnTo}`}</p>
  ),
}));

import AdminHomePage, { metadata } from "./page";

beforeEach(() => {
  redirect.mockClear();
});

describe("/admin (Home)", () => {
  it("is named Home in its tab", () => {
    expect(metadata.title).toBe("Home");
  });

  it("still renders today's content, named Home", async () => {
    render(await AdminHomePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("screen:Home:/admin")).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["item", "payment:1", "/admin/works?item=payment%3A1"],
    ["area", "finance", "/admin/works?area=finance"],
    ["assignment", "mine", "/admin/works?assignment=mine"],
    ["period", "7", "/admin/works?period=7"],
  ])("redirects ?%s= to Works with the query kept", async (key, value, to) => {
    await expect(
      AdminHomePage({ searchParams: Promise.resolve({ [key]: value }) }),
    ).rejects.toThrow(`NEXT_REDIRECT:${to}`);
    expect(redirect).toHaveBeenCalledWith(to);
  });

  it("keeps the impersonation warning on Home", async () => {
    render(
      await AdminHomePage({ searchParams: Promise.resolve({ impersonation_end_warning: "1" }) }),
    );
    expect(redirect).not.toHaveBeenCalled();
  });
});

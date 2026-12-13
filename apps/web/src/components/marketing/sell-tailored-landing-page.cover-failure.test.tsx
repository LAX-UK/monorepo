import { SellTailoredLandingPage } from "@/components/marketing/sell-tailored-landing-page";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { sellCoverView } = vi.hoisted(() => ({ sellCoverView: vi.fn() }));

vi.mock("@/lib/sell-pages/sell-cover", () => ({ sellCoverView }));
vi.mock("@/lib/departments/load-department-evidence", () => ({
  loadDepartmentEvidence: vi.fn(async () => ({ ok: false })),
}));

const PROPS = {
  path: "/sell/watches",
  title: "Sell watches",
  description: "Sell your watch with us.",
  lead: "A lead.",
  bullets: ["One"],
  breadcrumbLabel: "Watches",
} as const;

describe("SellTailoredLandingPage cover failure", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs and renders the title without a cover picture when the cover throws", async () => {
    sellCoverView.mockImplementation(() => {
      throw new Error("cover exploded");
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ui = await SellTailoredLandingPage({ ...PROPS });
    const client = new QueryClient();
    render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
    expect(screen.getByRole("heading", { level: 1, name: "Sell watches" })).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("cover"), expect.any(Error));
  });
});

import { LazySaleroomCatalogSort } from "@/components/sections/saleroom/saleroom-catalog-sort.lazy";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/foo/123",
  useSearchParams: () => new URLSearchParams("sort=priceDesc"),
}));

/** The kit sort button once it is the menu's trigger (the stand-in has the same name but no popup). */
const menuTrigger = () =>
  waitFor(() => {
    const trigger = screen.getByRole("button", { name: "Sort: Price: high to low", hidden: true });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    return trigger;
  });

// The tests share the module cache and run in order: first visit, then a later client navigation.
describe("LazySaleroomCatalogSort", () => {
  it("shows the choice as text, then the menu once it arrives", async () => {
    render(<LazySaleroomCatalogSort sortLabel="Price: high to low" />);
    const standIn = screen.getByRole("button", { name: "Sort: Price: high to low" });
    expect(standIn).not.toHaveAttribute("aria-haspopup");
    const trigger = await menuTrigger();
    // Same measurements, so nothing moves when the menu replaces the stand-in.
    expect(trigger.className).toBe(standIn.className);
  });

  it("draws the menu on its first render once it has arrived (client navigation)", () => {
    render(<LazySaleroomCatalogSort sortLabel="Price: high to low" />);
    expect(screen.getByRole("button", { name: "Sort: Price: high to low" })).toHaveAttribute(
      "aria-haspopup",
      "menu",
    );
  });
});

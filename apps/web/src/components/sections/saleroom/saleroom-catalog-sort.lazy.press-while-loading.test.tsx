import { LazySaleroomCatalogSort } from "@/components/sections/saleroom/saleroom-catalog-sort.lazy";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/foo/123",
  useSearchParams: () => new URLSearchParams("sort=priceDesc"),
}));

/** The sort chunk is held back until the test lets it through. */
const chunk = vi.hoisted(() => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { gate, release };
});

vi.mock("@/components/sections/saleroom/saleroom-catalog-sort", async () => {
  const actual = await vi.importActual<
    typeof import("@/components/sections/saleroom/saleroom-catalog-sort")
  >("@/components/sections/saleroom/saleroom-catalog-sort");
  await chunk.gate;
  return actual;
});

beforeAll(() => {
  // jsdom has no layout; Radix measures the menu when it opens.
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
});

/** The kit sort button once it is the menu's trigger (the stand-in has the same name but no popup). */
const menuTrigger = () =>
  waitFor(() => {
    const trigger = screen.getByRole("button", { name: "Sort: Price: high to low", hidden: true });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    return trigger;
  });

describe("LazySaleroomCatalogSort pressed before the menu has arrived", () => {
  it("opens the list when the menu arrives after Enter on the button", async () => {
    render(<LazySaleroomCatalogSort sortLabel="Price: high to low" />);
    const standIn = screen.getByRole("button", { name: "Sort: Price: high to low" });
    act(() => standIn.focus());
    fireEvent.keyDown(standIn, { key: "Enter" });

    await act(async () => {
      chunk.release();
    });

    const select = await menuTrigger();
    expect(select).toHaveAttribute("aria-expanded", "true");
    expect(
      await screen.findByRole("menuitemradio", { name: "Price: high to low" }),
    ).toBeInTheDocument();
  });
});

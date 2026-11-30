import { saveAuctionInterestPreferences } from "@/app/(client)/settings/interests/actions";
import { AuctionInterestsSettingsForm } from "@/components/dashboard/auction-interests-settings-form";
import { BUYER_INTERESTS } from "@/lib/onboarding/buyer-interest-manifest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(client)/settings/interests/actions", () => ({
  saveAuctionInterestPreferences: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    sizes: _sizes,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
    sizes?: string;
  }) => (
    // biome-ignore lint/a11y/useAltText: alt is supplied by the component under test.
    <img {...props} />
  ),
}));

function requireCategoryId(value: string | undefined): string {
  if (!value) throw new Error("expected a category id");
  return value;
}

describe("AuctionInterestsSettingsForm", () => {
  it("pairs every card surface with theme tokens, never a fixed light colour", () => {
    const { container } = render(
      <AuctionInterestsSettingsForm
        categoryIdBySlug={{ paintings: "category-art" }}
        initialCategoryIds={[]}
      />,
    );
    const cards = container.querySelectorAll("label.lax-card, div[aria-disabled='true']");
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card.className).toContain("bg-surface-container-lowest");
      expect(card.className).toContain("text-on-surface");
      expect(card.className).not.toMatch(/\bbg-white\b/);
    }
  });

  it("uses the kit's card hover: an unchecked card lifts 1px, and nothing animates its shadow", () => {
    const { container } = render(
      <AuctionInterestsSettingsForm
        categoryIdBySlug={{ paintings: "category-art", "watches-clocks": "category-watches" }}
        initialCategoryIds={["category-art"]}
      />,
    );
    const art = screen.getByRole("checkbox", { name: "Art" }).closest("label") as HTMLElement;
    const watches = screen
      .getByRole("checkbox", { name: "Watches" })
      .closest("label") as HTMLElement;
    expect(art).toHaveClass("lax-card");
    expect(art).not.toHaveClass("lax-card-lift");
    expect(watches).toHaveClass("lax-card", "lax-card-lift");
    for (const label of container.querySelectorAll("label.lax-card")) {
      expect(label.className).not.toMatch(/translate-y|box-shadow|transition-\[|duration-\d/);
    }
  });

  it("updates selections without onboarding skip copy", () => {
    render(
      <AuctionInterestsSettingsForm
        categoryIdBySlug={{
          paintings: "category-art",
          "watches-clocks": "category-watches",
          jewellery: "category-jewellery",
          "coins-medals": "category-coins",
          sculpture: "category-sculpture",
          antiques: "category-antiques",
          memorabilia: "category-memorabilia",
          "mixed-media": "category-mixed",
        }}
        initialCategoryIds={[]}
      />,
    );

    expect(screen.queryByRole("button", { name: /skip personalization/i })).not.toBeInTheDocument();
    expect(screen.getByText(/changes here do not repeat onboarding/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Art" }));
    expect(screen.getByRole("button", { name: "Save interests" })).toBeEnabled();
  });

  it("does not treat an archived category id as a selected live interest", () => {
    const { container } = render(
      <AuctionInterestsSettingsForm
        categoryIdBySlug={{
          paintings: "category-art",
          "watches-clocks": "category-watches",
          jewellery: "category-jewellery",
          "coins-medals": "category-coins",
          sculpture: "category-sculpture",
          antiques: "category-antiques",
          memorabilia: "category-memorabilia",
          "mixed-media": "category-mixed",
        }}
        initialCategoryIds={["archived-category"]}
      />,
    );

    expect(screen.getByRole("checkbox", { name: "Art" })).not.toBeChecked();
    expect(container.querySelectorAll('input[type="hidden"][name="categoryId"]')).toHaveLength(0);
  });

  it("disables save and surfaces unavailable tiles when the catalog is incomplete", () => {
    render(
      <AuctionInterestsSettingsForm
        categoryIdBySlug={{ paintings: requireCategoryId("category-art") }}
        initialCategoryIds={[]}
      />,
    );

    expect(screen.getByText(/temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save interests" })).toBeDisabled();
  });

  it("forgets the home page's 'For you' hints once interests are saved", async () => {
    window.localStorage.setItem("bid:for-you:will-show:u1", "1");
    window.localStorage.setItem("unrelated", "keep");
    vi.mocked(saveAuctionInterestPreferences).mockResolvedValue({
      error: null,
      redirectTo: "/settings",
      savedCategoryIds: ["category-art"],
    } as never);
    render(
      <AuctionInterestsSettingsForm
        categoryIdBySlug={Object.fromEntries(
          BUYER_INTERESTS.map((i) => [i.categorySlug, `id-${i.categorySlug}`]),
        )}
        initialCategoryIds={[]}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Art" }));
    fireEvent.click(screen.getByRole("button", { name: "Save interests" }));
    await waitFor(() => expect(window.localStorage.getItem("bid:for-you:will-show:u1")).toBeNull());
    expect(window.localStorage.getItem("unrelated")).toBe("keep");
  });
});

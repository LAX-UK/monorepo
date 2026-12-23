import { completeBuyerInterests } from "@/app/(task)/onboarding/interests/actions";
import { BuyerInterestsForm } from "@/components/onboarding/buyer-interests-form";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(task)/onboarding/interests/actions", () => ({
  completeBuyerInterests: vi.fn(),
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

describe("BuyerInterestsForm", () => {
  it("exposes labelled checkbox choices and updates selection accessibly", () => {
    render(
      <BuyerInterestsForm
        next="/watching"
        source="post_verify"
        categoryIdBySlug={{ paintings: "category-art", "watches-clocks": "category-watches" }}
        initialCategoryIds={["category-art"]}
      />,
    );
    expect(screen.getByRole("group", { name: /choose your areas of interest/i })).toBeVisible();
    const art = screen.getByRole("checkbox", { name: "Art" });
    const watches = screen.getByRole("checkbox", { name: "Watches" });
    expect(art.closest("label")).toHaveClass("border-lax-ink", "bg-lax-surface");
    expect(art).toBeChecked();
    expect(watches).not.toBeChecked();
    fireEvent.click(watches);
    fireEvent.click(art);
    expect(watches).toBeChecked();
    expect(art).not.toBeChecked();
    const skipButton = screen.getByRole("button", { name: /skip personalization/i });
    expect(skipButton).toHaveAttribute("name", "skip");
    // The kit's ghost and primary buttons, both at 44px.
    expect(skipButton).toHaveClass("h-lax-control-lg");
    expect(skipButton).not.toHaveClass("bg-lax-ink");
    const continueButton = screen.getByRole("button", { name: "Continue" });
    expect(continueButton).toHaveAttribute("type", "submit");
    expect(continueButton).toHaveClass("bg-lax-ink", "h-lax-control-lg");
  });

  it("uses the kit's card hover: an unchecked card lifts 1px and its picture zooms, all by the kit", () => {
    const { container } = render(
      <BuyerInterestsForm
        next="/watching"
        source="post_verify"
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
      const img = label.querySelector("img") as HTMLImageElement;
      // The kit zoom; MediaImage's own load fade stays on the image (the kit composes the two).
      expect(img).toHaveClass("lax-card-zoom", "lax-image-fade");
      expect(img.className).not.toMatch(/scale-\[|duration-500/);
    }
  });

  it("submits selected category ids via hidden inputs", () => {
    const { container } = render(
      <BuyerInterestsForm
        next="/watching"
        source="post_verify"
        categoryIdBySlug={{ paintings: "category-art", "watches-clocks": "category-watches" }}
        initialCategoryIds={["category-art"]}
      />,
    );

    expect(container.querySelectorAll('input[type="hidden"][name="categoryId"]')).toHaveLength(1);
    expect(container.querySelector('input[type="hidden"][name="categoryId"]')).toHaveValue(
      "category-art",
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Watches" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Art" }));

    const hiddenInputs = container.querySelectorAll('input[type="hidden"][name="categoryId"]');
    expect(hiddenInputs).toHaveLength(1);
    expect(hiddenInputs[0]).toHaveValue("category-watches");
  });

  it("does not treat an archived category id as a selected live interest", () => {
    const { container } = render(
      <BuyerInterestsForm
        next="/home"
        source="post_verify"
        categoryIdBySlug={{ paintings: "category-art" }}
        initialCategoryIds={["archived-category"]}
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Art" })).not.toBeChecked();
    expect(container.querySelectorAll('input[type="hidden"][name="categoryId"]')).toHaveLength(0);
  });

  it("omits manifest choices that have no live category mapping", () => {
    render(
      <BuyerInterestsForm
        next="/home"
        source="post_verify"
        categoryIdBySlug={{ paintings: "category-art" }}
        initialCategoryIds={[]}
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Art" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Watches" })).not.toBeInTheDocument();
  });

  it("announces a failed save in a live region that was mounted empty, and keeps the choices", async () => {
    vi.mocked(completeBuyerInterests).mockResolvedValueOnce({
      error: "Something went wrong saving your interests.",
      redirectTo: null,
      submission: null,
    });
    const { container } = render(
      <BuyerInterestsForm
        next="/watching"
        source="post_verify"
        categoryIdBySlug={{ paintings: "category-art" }}
        initialCategoryIds={["category-art"]}
      />,
    );
    const live = container.querySelector("[data-lax-live]") as HTMLElement;
    expect(live).toHaveAttribute("role", "alert");
    expect(live).toHaveAttribute("aria-live", "assertive");
    expect(live).toBeEmptyDOMElement();
    await act(async () => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    });
    expect(live).toHaveTextContent("Something went wrong saving your interests.");
    expect(container.querySelectorAll('input[type="hidden"][name="categoryId"]')).toHaveLength(1);
  });
});

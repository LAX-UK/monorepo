import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CardHeader } from "./index.js";

describe("CardHeader", () => {
  it("renders the title as an h2 with the given id", () => {
    render(<CardHeader id="needs-you-heading" title="Needs you" />);
    const heading = screen.getByRole("heading", { level: 2, name: "Needs you" });
    expect(heading).toHaveAttribute("id", "needs-you-heading");
    expect(heading.className).toContain("text-base");
    expect(heading.className).toContain("font-semibold");
  });

  it("names a card through aria-labelledby", () => {
    render(
      <section aria-labelledby="works-heading">
        <CardHeader id="works-heading" title="Your works" />
      </section>,
    );
    expect(screen.getByRole("region", { name: "Your works" })).toBeInTheDocument();
  });

  it("shows no link without an address and a label", () => {
    const { rerender } = render(<CardHeader id="h" title="Works" />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<CardHeader id="h" title="Works" linkHref="/works" />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<CardHeader id="h" title="Works" linkLabel="View all" />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows one link, named by its label, when it has both", () => {
    render(<CardHeader id="h" title="Works" linkHref="/works" linkLabel="View all" />);
    const link = screen.getByRole("link", { name: "View all" });
    expect(link).toHaveAttribute("href", "/works");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("keeps 16px side padding on a phone and 20px from sm", () => {
    const { container } = render(<CardHeader id="h" title="Works" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("px-4");
    expect(root.className).toContain("sm:px-5");
  });
});

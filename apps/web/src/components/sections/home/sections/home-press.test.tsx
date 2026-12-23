import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HomePressSection } from "./home-press";

afterEach(cleanup);

describe("HomePressSection card link", () => {
  it("gives each card one link, the headline, that opens the article in a new tab", () => {
    const { container } = render(
      <HomePressSection
        items={[
          { id: "p1", href: "https://example.com/a", label: "The Times", headline: "A sale" },
        ]}
      />,
    );
    const card = container.querySelector("li");
    expect(card?.querySelectorAll("a")).toHaveLength(1);
    expect(card).toHaveClass("relative");
    const link = screen.getByRole("link", { name: /A sale/ });
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});

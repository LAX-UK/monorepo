import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaleroomHeroSidebar } from "./saleroom-hero-sidebar";

describe("SaleroomHeroSidebar", () => {
  it("keeps the actions directly under the stats, with no stretching", () => {
    const { container } = render(
      <SaleroomHeroSidebar
        timing={<p>timing</p>}
        stats={<p>stats</p>}
        toolbar={null}
        actions={<button type="button">Register to bid</button>}
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).not.toMatch(/min-h-full/);
    const actions = screen.getByRole("button", { name: "Register to bid" }).parentElement;
    expect(actions?.className).not.toMatch(/mt-auto/);
    expect(actions?.previousElementSibling).toHaveTextContent("stats");
  });
});

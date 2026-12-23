import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PortfolioNotices } from "./portfolio-notices";

describe("PortfolioNotices", () => {
  it("draws each notice as a kit warning on the 12px card radius", () => {
    const html = renderToStaticMarkup(
      <PortfolioNotices notices={[{ id: "partial-shop", text: "Some works are missing." }]} />,
    );
    expect(html).toContain('data-tone="warning"');
    expect(html).toContain("rounded-lax-card");
    expect(html).not.toContain("rounded-2xl");
  });

  it("offers a retry link only when a product did not answer", () => {
    const answered = renderToStaticMarkup(
      <PortfolioNotices notices={[{ id: "partial-shop", text: "x" }]} retryHref="/again" />,
    );
    const unanswered = renderToStaticMarkup(
      <PortfolioNotices notices={[{ id: "unavailable-bid", text: "x" }]} retryHref="/again" />,
    );
    expect(answered).not.toContain("Try again");
    expect(unanswered).toContain('href="/again"');
  });
});

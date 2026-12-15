/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BidGalleryTeamBand } from "./bid-gallery-team-band";

afterEach(cleanup);

describe("BidGalleryTeamBand", () => {
  it("shows the title, the page's action and the client-services lines", () => {
    render(
      <BidGalleryTeamBand
        eyebrow="Questions?"
        title="Client services"
        body="We can help."
        actions={<a href="/contact">Contact us</a>}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Client services" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact us" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "0800 208 4800" }).getAttribute("href")).toBe(
      "tel:08002084800",
    );
    expect(screen.getByText(/156 New Cavendish Street/)).toBeInTheDocument();
    expect(screen.getByText(/Weekdays, 09:00 - 18:00 GMT/)).toBeInTheDocument();
  });

  it("keeps the eyebrow in the text colour, not the product accent", () => {
    render(<BidGalleryTeamBand eyebrow="Questions?" title="T" body="B" actions={null} />);
    expect(screen.getByText("Questions?").className).not.toContain("product-accent");
  });

  it("shows the reply promise only when given", () => {
    const { rerender } = render(
      <BidGalleryTeamBand eyebrow="E" title="T" body="B" actions={null} />,
    );
    expect(screen.queryByText("We reply within a day.")).toBeNull();
    rerender(
      <BidGalleryTeamBand
        eyebrow="E"
        title="T"
        body="B"
        actions={null}
        note="We reply within a day."
      />,
    );
    expect(screen.getByText("We reply within a day.")).toBeInTheDocument();
  });
});

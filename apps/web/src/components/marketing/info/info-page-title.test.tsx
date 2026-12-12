/** @vitest-environment jsdom */
import type { PageTitleCover } from "@/lib/page-covers/page-title-cover";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InfoPageTitle } from "./info-page-title";

afterEach(cleanup);

const trail = [
  { label: "Home", href: "/" },
  { label: "About", current: true },
];
const photo: PageTitleCover = {
  look: "photo",
  src: "https://media.test/cover.jpg",
  alt: "",
  credit: { text: "Lot 4 · Blue Study · Sold for £1,200", href: "/lot/blue-study/lot-4" },
};

describe("InfoPageTitle", () => {
  it("is the plain centred title with its trail when there is no cover", () => {
    const { container } = render(<InfoPageTitle title="Contact" trail={trail} />);
    expect(screen.getByRole("heading", { level: 1, name: "Contact" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(container.querySelector("header")?.getAttribute("data-variant")).toBe("plain");
  });

  it("is plain, never a hatched band, when the cover is plain", () => {
    const { container } = render(
      <InfoPageTitle title="About" trail={trail} cover={{ look: "plain" }} />,
    );
    expect(container.querySelector("header")?.getAttribute("data-variant")).toBe("plain");
    expect(container.querySelector("[data-variant='media']")).toBeNull();
  });

  it("shows a photo cover under the header, with the credit linking to the lot", () => {
    const { container } = render(<InfoPageTitle title="About" trail={trail} cover={photo} />);
    const header = container.querySelector("header");
    expect(header?.getAttribute("data-variant")).toBe("photo");
    expect(header?.hasAttribute("data-cover-under-header")).toBe(true);
    const credit = screen.getByRole("link", { name: /Blue Study/ });
    expect(credit.getAttribute("href")).toBe("/lot/blue-study/lot-4");
  });

  it("shows an object cover on the mat, not under the header", () => {
    const { container } = render(
      <InfoPageTitle
        title="Private sales"
        trail={trail}
        cover={{ ...photo, look: "object", alt: "A blue canvas" }}
      />,
    );
    const header = container.querySelector("header");
    expect(header?.getAttribute("data-variant")).toBe("object");
    expect(header?.hasAttribute("data-cover-under-header")).toBe(false);
  });

  it("carries the subtitle, facts and actions", () => {
    render(
      <InfoPageTitle
        title="Press centre"
        trail={trail}
        subtitle="Coverage and media."
        meta={["We reply within two hours."]}
        actions={<a href="#x">Coverage</a>}
      />,
    );
    expect(screen.getByText("Coverage and media.")).toBeInTheDocument();
    expect(screen.getByText("We reply within two hours.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Coverage" })).toBeInTheDocument();
  });
});

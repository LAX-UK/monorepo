/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/components/marketing/contact-form", () => ({
  ContactForm: () => <form aria-label="Contact form" />,
}));
vi.mock("@/lib/page-covers/load-page-cover.server", () => ({
  loadPageCover: vi.fn(async () => ({ look: "plain" })),
}));
vi.mock("@/lib/ecosystem/product-copy-hrefs", () => ({
  bidProductCopyHrefs: () => ({ art: "https://lax.art.test" }),
}));
vi.mock("@/components/private-sales/enquiry-host", () => ({
  EnquiryHost: () => <div data-testid="enquiry" />,
}));

const { default: BuyPage } = await import("./buy/page");
const { default: ContactPage } = await import("./contact/page");
const { default: AboutPage } = await import("./about/page");
const { default: FaqPage } = await import("./faq/page");
const { PrivateSalesPage } = await import("@/components/private-sales/private-sales-page");

afterEach(cleanup);

function expectNoRail() {
  expect(screen.queryByRole("navigation", { name: "Policies and information" })).toBeNull();
  expect(screen.queryByText(/Last updated/)).toBeNull();
}

function precedes(first: HTMLElement, second: HTMLElement) {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("How to buy", () => {
  it("explains first, then fees, then client services, and ends on the action", () => {
    render(<BuyPage />);
    expectNoRail();
    expect(screen.getByRole("heading", { level: 1, name: "How to buy" })).toBeInTheDocument();
    const steps = screen.getByRole("region", { name: "How buying works" });
    const fees = screen.getByRole("region", { name: "Buyer's premium and costs" });
    const team = screen.getByRole("heading", { level: 2, name: "Client services" });
    const ready = screen.getByRole("heading", { level: 2, name: "Ready to bid?" });
    expect(precedes(steps, fees)).toBe(true);
    expect(precedes(fees, team)).toBe(true);
    expect(precedes(team, ready)).toBe(true);
  });

  it("has three short steps, with fees out of them", () => {
    render(<BuyPage />);
    const steps = screen.getByRole("region", { name: "How buying works" });
    expect(steps.querySelectorAll("ol > li")).toHaveLength(3);
    expect(steps.textContent).not.toMatch(/premium/i);
    expect(screen.getByRole("region", { name: "Buyer's premium and costs" }).textContent).toMatch(
      /buyer's premium/i,
    );
  });
});

describe("Contact", () => {
  it("puts the team band and its direct lines under the title, before the form", async () => {
    render(await ContactPage({ searchParams: Promise.resolve({}) }));
    expectNoRail();
    const band = screen.getByTestId("bid-gallery-team-band");
    expect(band.textContent).toContain("0800 208 4800");
    expect(band.textContent).toContain("info@lax.bid");
    expect(precedes(band, screen.getByRole("form", { name: "Contact form" }))).toBe(true);
    expect(precedes(screen.getByRole("heading", { level: 1, name: "Contact" }), band)).toBe(true);
  });

  it("keeps the registered office and the other ways to write", async () => {
    render(await ContactPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/Registered office:/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument();
  });
});

describe("About", () => {
  it("links the first mention of lax art, and never names lax bid as a link", async () => {
    render((await AboutPage()) as ReactElement);
    const link = screen.getByRole("link", { name: "lax art" });
    expect(link).toHaveAttribute("href", "https://lax.art.test");
    expect(screen.queryByRole("link", { name: "lax bid" })).toBeNull();
  });

  it("keeps its wording, including the company history", async () => {
    render((await AboutPage()) as ReactElement);
    expectNoRail();
    expect(screen.getByRole("heading", { level: 1, name: "About lax bid" })).toBeInTheDocument();
    for (const name of [
      "Our foundation",
      "Development of lax bid",
      "Positioning",
      "Registration",
      "Our team",
      "Location",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByText(/incorporated in 2020/)).toBeInTheDocument();
  });

  it("opens with the two intro paragraphs before the first section", async () => {
    render((await AboutPage()) as ReactElement);
    const intro = screen.getByText(/dedicated auction platform of/);
    expect(precedes(intro, screen.getByRole("heading", { level: 2, name: "Positioning" }))).toBe(
      true,
    );
  });
});

describe("FAQ", () => {
  it("has the plain title, jump links to each group and no rail", () => {
    render(<FaqPage />);
    expectNoRail();
    expect(
      screen.getByRole("heading", { level: 1, name: "Frequently asked questions" }),
    ).toBeInTheDocument();
    const jump = screen.getByRole("navigation", { name: "Question groups" });
    expect(jump.querySelectorAll("a").length).toBeGreaterThan(0);
    for (const link of jump.querySelectorAll("a")) {
      expect(document.getElementById(link.getAttribute("href")?.slice(1) ?? "")).not.toBeNull();
    }
  });
});

describe("Private sales", () => {
  const cover = {
    look: "photo",
    src: "https://media.test/c.jpg",
    alt: "",
    credit: null,
  } as const;

  it("shows the cover title with the enquiry beneath it and no rail", () => {
    const { container } = render(<PrivateSalesPage initialPath="sell" cover={cover} />);
    expectNoRail();
    expect(container.querySelector("header")?.getAttribute("data-variant")).toBe("photo");
    expect(screen.getByRole("heading", { level: 1, name: "Private sales" })).toBeInTheDocument();
    expect(screen.getByTestId("enquiry")).toBeInTheDocument();
  });

  it("is a plain title when staff chose no picture", () => {
    const { container } = render(<PrivateSalesPage initialPath="sell" cover={{ look: "plain" }} />);
    expect(container.querySelector("header")?.getAttribute("data-variant")).toBe("plain");
  });
});

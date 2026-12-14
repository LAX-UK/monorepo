import { ImageSrcResolverProvider } from "@auction/ui/lib/image-src-context";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketingPageTitle } from "./marketing-page-title.js";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority,
    sizes: _sizes,
    ...props
  }: ComponentProps<"img"> & { fill?: boolean; priority?: boolean; sizes?: string }) => (
    // biome-ignore lint/a11y/useAltText: alt is supplied by the component under test.
    <img {...props} data-priority={priority ? "true" : "false"} />
  ),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MarketingPageTitle", () => {
  describe("picture that cannot show", () => {
    it("falls back when the picture is already broken before hydration", () => {
      vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
      vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0);
      const { container } = render(
        <MarketingPageTitle
          variant="photo"
          title="Paintings"
          image={{ src: "https://cdn.example.com/a.jpg", alt: "" }}
          heroSignal={<i data-testid="signal" />}
        />,
      );
      expect(container.querySelector("img")).toBeNull();
      expect(screen.queryByTestId("signal")).toBeNull();
      expect(container.querySelector("[data-title-picture-failed]")).not.toBeNull();
    });

    it("falls back when the host's address rules drop a non-empty address", () => {
      const { container } = render(
        <ImageSrcResolverProvider resolve={() => null}>
          <MarketingPageTitle
            variant="object"
            title="Sculpture"
            image={{ src: "https://cdn.example.com/a.jpg", alt: "" }}
            credit={{ text: "Lot 4" }}
          />
        </ImageSrcResolverProvider>,
      );
      expect(container.querySelector("img")).toBeNull();
      expect(screen.queryByText("Lot 4")).toBeNull();
      expect(container.querySelector("[data-title-picture-failed]")).not.toBeNull();
    });
  });

  it("renders a plain band with the h1, subtitle and a linked chip", () => {
    const { container } = render(
      <MarketingPageTitle
        title="Understand Art"
        subtitle="A growing series of guides."
        chip={{ label: "Collecting guide", href: "/collector-hub" }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Understand Art" })).toBeVisible();
    expect(screen.getByText("A growing series of guides.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Collecting guide" })).toHaveAttribute(
      "href",
      "/collector-hub",
    );
    expect(container.querySelector("header")).toHaveAttribute("data-variant", "plain");
    expect(container.querySelector("img")).toBeNull();
  });

  it("renders a static chip when it has no href and omits empty optional parts", () => {
    render(
      <MarketingPageTitle title="Contact" eyebrow={null} subtitle="" chip={{ label: "Tag" }} />,
    );
    expect(screen.getByText("Tag").tagName).toBe("SPAN");
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByText(/./)).toHaveLength(2);
  });

  it("renders the media variant with image, scrim, eyebrow and meta lines", () => {
    const { container } = render(
      <MarketingPageTitle
        variant="media"
        title="Fragments of a Familiar World"
        eyebrow="Closed"
        image={{ src: "https://cdn.example.com/cover.jpg", alt: "" }}
        priority
        meta={["Exhibition · 18 Aug – 27 Aug 2026", " "]}
      />,
    );
    const header = container.querySelector("header");
    expect(header).toHaveAttribute("data-variant", "media");
    expect(header?.className).toContain("var(--color-hero-foreground");
    expect(screen.getByText("Closed")).toBeVisible();
    expect(screen.getByText("Exhibition · 18 Aug – 27 Aug 2026")).toBeVisible();
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("data-priority", "true");
    expect(header?.querySelector('[class*="--color-scrim-page-title"]')).toHaveAttribute(
      "aria-hidden",
    );
  });

  it("renders actions under the text", () => {
    render(
      <MarketingPageTitle title="Claude Monet" actions={<button type="button">Follow</button>} />,
    );
    expect(screen.getByRole("button", { name: "Follow" })).toBeVisible();
  });

  it("keeps the media variant's actions as direct flex items of the band", () => {
    const { container } = render(
      <MarketingPageTitle
        variant="media"
        title="Claude Monet"
        image={{ src: "https://cdn.example.com/cover.jpg", alt: "" }}
        actions={<button type="button">Follow</button>}
      />,
    );
    const wrapper = screen.getByRole("button", { name: "Follow" }).parentElement;
    expect(wrapper).toHaveClass("contents");
    expect(wrapper?.parentElement).toBe(container.querySelector("header"));
  });

  it("keeps the standard height by default and trims it when compact", () => {
    const { container, rerender } = render(<MarketingPageTitle title="Contact" />);
    const header = container.querySelector("header");
    expect(header).toHaveAttribute("data-density", "standard");
    expect(header?.className).toContain("min-h-[240px]");

    rerender(<MarketingPageTitle title="Contact" density="compact" />);
    expect(header).toHaveAttribute("data-density", "compact");
    expect(header?.className).not.toContain("min-h-[240px]");
  });

  describe("photo look", () => {
    const photo = {
      variant: "photo" as const,
      title: "Paintings",
      subtitle: "Oil, acrylic and watercolour.",
      image: { src: "https://cdn.example.com/paintings.jpg", color: "#3a3a3a", alt: "" },
      priority: true,
    };

    it("renders the picture under a scrim with the title and subtitle", () => {
      const { container } = render(<MarketingPageTitle {...photo} />);
      const header = container.querySelector("header");
      expect(header).toHaveAttribute("data-variant", "photo");
      expect(header?.className).toContain("md:min-h-[31.25rem]");
      expect(header?.className).toContain("min-h-[20rem]");
      expect(header?.style.getPropertyValue("--title-picture-bg")).toBe("#3a3a3a");
      expect(container.querySelector("[data-title-picture=cover] img")).toHaveAttribute(
        "data-priority",
        "true",
      );
      const scrim = container.querySelector('[data-title-picture=cover] [aria-hidden="true"]');
      expect(scrim?.className).toContain("--color-scrim-hero-mid");
      expect(scrim?.className).not.toContain("blur");
      expect(screen.getByRole("heading", { level: 1, name: "Paintings" }).className).toContain(
        "--text-title-section",
      );
      expect(screen.getByText("Oil, acrylic and watercolour.")).toBeVisible();
    });

    it("registers the hero signal only while the picture is on screen", () => {
      render(<MarketingPageTitle {...photo} heroSignal={<i data-testid="signal" />} />);
      expect(screen.getByTestId("signal")).toBeInTheDocument();
    });

    it("pulls the band under the header only when asked", () => {
      const { container, rerender } = render(<MarketingPageTitle {...photo} />);
      expect(container.querySelector("header")?.className).not.toContain("--header-height");
      rerender(<MarketingPageTitle {...photo} underHeader />);
      expect(container.querySelector("header")?.className).toContain("--header-height");
    });

    it("marks a band under the header, so the host's header can draw before its scripts run", () => {
      const { container, rerender } = render(<MarketingPageTitle {...photo} />);
      expect(container.querySelector("[data-cover-under-header]")).toBeNull();
      rerender(<MarketingPageTitle {...photo} underHeader />);
      expect(container.querySelector("header[data-cover-under-header]")).not.toBeNull();
    });

    it("shows a credit line, linked when it has an address", () => {
      render(
        <MarketingPageTitle
          {...photo}
          credit={{ text: "Lot 1 · Venice · Sold for £162,500", href: "/lots/1" }}
        />,
      );
      expect(
        screen.getByRole("link", { name: "Lot 1 · Venice · Sold for £162,500" }),
      ).toHaveAttribute("href", "/lots/1");
    });

    it("shows an unlinked credit as text", () => {
      render(<MarketingPageTitle {...photo} credit={{ text: "Lot 2 · Sold" }} />);
      expect(screen.getByText("Lot 2 · Sold")).toBeVisible();
      expect(screen.queryByRole("link")).toBeNull();
    });

    it("falls back to the plain title with no picture and no signal when the address is empty", () => {
      const { container } = render(
        <MarketingPageTitle
          {...photo}
          image={{ src: "  ", alt: "" }}
          credit={{ text: "Lot 2" }}
          heroSignal={<i data-testid="signal" />}
        />,
      );
      expect(container.querySelector("header")).toHaveAttribute("data-variant", "plain");
      expect(container.querySelector("img")).toBeNull();
      expect(screen.queryByTestId("signal")).toBeNull();
      expect(screen.queryByText("Lot 2")).toBeNull();
      expect(container.querySelector("[data-title-picture-failed]")).toBeNull();
    });

    it("drops the picture, scrim, credit and hero signal when the picture fails", () => {
      const { container } = render(
        <MarketingPageTitle
          {...photo}
          credit={{ text: "Lot 2", href: "/lots/2" }}
          heroSignal={<i data-testid="signal" />}
        />,
      );
      fireEvent.error(container.querySelector("img") as HTMLImageElement);
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("[data-title-picture]")).toBeNull();
      expect(screen.queryByTestId("signal")).toBeNull();
      expect(screen.queryByText("Lot 2")).toBeNull();
      expect(container.querySelector("[data-title-picture-failed]")).not.toBeNull();
      expect(container.querySelector("[data-title-picture-failed]")).not.toBeVisible();
      expect(screen.getByRole("heading", { level: 1, name: "Paintings" })).toBeVisible();
    });

    it("lets a long title balance across lines", () => {
      render(
        <MarketingPageTitle
          {...photo}
          title="Estates, collections and corporate disposals handled by one specialist"
        />,
      );
      const heading = screen.getByRole("heading", { level: 1 });
      expect(heading.className).toContain("text-balance");
      expect(heading.className).toContain("max-w-[800px]");
    });
  });

  describe("object look", () => {
    const object = {
      variant: "object" as const,
      title: "Sculpture",
      subtitle: "Bronze, marble and installation.",
      image: { src: "https://cdn.example.com/bronze.jpg", alt: "The Age of Bronze" },
      credit: { text: "Lot 4 · The Age of Bronze · Sold for £120,000", href: "/lots/4" },
    };

    it("shows the whole object on the mat with a credit and no hero signal", () => {
      const { container } = render(<MarketingPageTitle {...object} />);
      expect(container.querySelector("header")).toHaveAttribute("data-variant", "object");
      const picture = container.querySelector("[data-title-picture=contain]");
      expect(picture?.querySelector("img")).toHaveAttribute("alt", "The Age of Bronze");
      expect(picture?.querySelector("img")?.className).toContain("object-contain");
      expect(picture?.querySelector("img")?.className).not.toContain("object-cover");
      expect(screen.getByRole("link", { name: /Lot 4/ })).toHaveAttribute("href", "/lots/4");
      expect(screen.getByRole("heading", { level: 1, name: "Sculpture" })).toBeVisible();
    });

    it("captions the object with its credit and hides the figure when the picture fails", () => {
      const { container } = render(<MarketingPageTitle {...object} />);
      const caption = container.querySelector("figure > figcaption[data-title-credit]");
      expect(caption).not.toBeNull();
      expect(container.querySelector("figure")?.className).toContain(
        "group-has-[[data-title-picture-failed]]/title:hidden",
      );
    });

    it("puts the picture above the title on a phone", () => {
      const { container } = render(<MarketingPageTitle {...object} />);
      expect(container.querySelector("figure")?.className).toContain("order-first");
    });

    it("falls back to the plain title when the picture fails", () => {
      const { container } = render(<MarketingPageTitle {...object} />);
      fireEvent.error(container.querySelector("img") as HTMLImageElement);
      expect(container.querySelector("img")).toBeNull();
      expect(screen.queryByRole("link", { name: /Lot 4/ })).toBeNull();
      expect(container.querySelector("[data-title-picture-failed]")).not.toBeNull();
    });

    it("renders plain with no picture", () => {
      const { container } = render(<MarketingPageTitle {...object} image={{ src: "", alt: "" }} />);
      expect(container.querySelector("header")).toHaveAttribute("data-variant", "plain");
      expect(container.querySelector("img")).toBeNull();
    });
  });

  describe("plain look", () => {
    it("centres wrapped actions only when the title is centred", () => {
      const actions = <a href="/x">Go</a>;
      const centred = render(<MarketingPageTitle title="A" actions={actions} />);
      expect(centred.container.querySelector("a")?.parentElement?.className).toContain(
        "justify-center",
      );
      centred.unmount();
      const start = render(<MarketingPageTitle title="A" align="start" actions={actions} />);
      expect(start.container.querySelector("a")?.parentElement?.className).not.toContain(
        "justify-center",
      );
    });

    it("shows a breadcrumb slot above the title in every look", () => {
      const crumb = <nav aria-label="Breadcrumb">Home / Sell</nav>;
      const { rerender } = render(<MarketingPageTitle title="Sell" breadcrumb={crumb} />);
      expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
      rerender(
        <MarketingPageTitle
          variant="photo"
          title="Sell"
          breadcrumb={crumb}
          image={{ src: "https://cdn.example.com/a.jpg", alt: "" }}
        />,
      );
      expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
      rerender(
        <MarketingPageTitle
          variant="object"
          title="Sell"
          breadcrumb={crumb}
          image={{ src: "https://cdn.example.com/a.jpg", alt: "" }}
        />,
      );
      expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
    });

    it("centres by default and starts at the page gutter with align start", () => {
      const { container, rerender } = render(<MarketingPageTitle title="Auctions" />);
      const centred = container.querySelector("header > div");
      expect(centred?.className).toContain("text-center");
      expect(container.querySelector("header")).toHaveAttribute("data-align", "center");

      rerender(<MarketingPageTitle title="Auctions" align="start" />);
      const start = container.querySelector("header > div");
      expect(container.querySelector("header")).toHaveAttribute("data-align", "start");
      expect(start?.className).toContain("text-start");
      expect(start?.className).toContain("max-w-[var(--container-max,1440px)]");
      expect(start?.className).not.toContain("text-center");
    });
  });
});

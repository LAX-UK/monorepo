import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentPageTitle } from "./department-page-title";

vi.mock("@/components/layout/bid-hero-signal", () => ({
  BidHeroSignal: () => <span data-testid="hero-signal" />,
}));
vi.mock("@auction/marketing-ui/marketing-page-title", () => ({
  MarketingPageTitle: (props: Record<string, unknown>) => (
    <div data-testid="title" data-variant={String(props.variant ?? "plain")}>
      {JSON.stringify({
        image: props.image,
        credit: props.credit,
        underHeader: props.underHeader,
        className: props.className,
        hasSignal: Boolean(props.heroSignal),
      })}
    </div>
  ),
}));

afterEach(cleanup);

const base = { title: "Paintings", breadcrumb: null } as const;
const focal = { x: 0.5, y: 0.5 };

function variantOf(container: HTMLElement) {
  const node = container.querySelector("[data-testid=title]");
  return {
    variant: node?.getAttribute("data-variant"),
    data: JSON.parse(node?.textContent ?? "{}"),
  };
}

describe("DepartmentPageTitle", () => {
  it("shows a photo cover under the header, with the hero signal", () => {
    const { container } = render(
      <DepartmentPageTitle
        {...base}
        cover={{
          look: "photo",
          image: { key: "/a.jpg", width: null, height: null },
          focal,
          crop: null,
          credit: null,
          alt: null,
        }}
      />,
    );
    const { variant, data } = variantOf(container);
    expect(variant).toBe("photo");
    expect(data).toMatchObject({
      image: { src: "/a.jpg", alt: "" },
      underHeader: true,
      hasSignal: true,
    });
  });

  it("shows an object cover with its credit and no hero signal", () => {
    const { container } = render(
      <DepartmentPageTitle
        {...base}
        cover={{
          look: "object",
          image: { key: "/b.jpg", width: null, height: null },
          focal,
          crop: null,
          credit: { text: "Lot 1 · Car", href: "/lot/car/1" },
          alt: null,
        }}
      />,
    );
    const { variant, data } = variantOf(container);
    expect(variant).toBe("object");
    expect(data.credit).toEqual({ text: "Lot 1 · Car", href: "/lot/car/1" });
    expect(data.hasSignal).toBe(false);
  });

  it("drops the picture look's minimum height so a failed picture leaves no blank band", () => {
    for (const look of ["photo", "object"] as const) {
      const { container } = render(
        <DepartmentPageTitle
          {...base}
          cover={{
            look,
            image: { key: "/a.jpg", width: null, height: null },
            focal,
            crop: null,
            credit: null,
            alt: null,
          }}
        />,
      );
      const { data } = variantOf(container);
      expect(data.className).toContain("has-[[data-title-picture-failed]]:min-h-0");
      expect(data.className).toContain("lg:has-[[data-title-picture-failed]]:min-h-0");
      cleanup();
    }
  });

  it("is plain with no cover, or a picture that cannot be addressed", () => {
    expect(
      variantOf(render(<DepartmentPageTitle {...base} cover={{ look: "plain" }} />).container)
        .variant,
    ).toBe("plain");
    cleanup();
    const unaddressable = {
      look: "photo" as const,
      image: { key: "", width: null, height: null },
      focal,
      crop: null,
      credit: null,
      alt: null,
    };
    expect(
      variantOf(render(<DepartmentPageTitle {...base} cover={unaddressable} />).container).variant,
    ).toBe("plain");
  });
});

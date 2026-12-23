import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  BID_COVER_FIXTURES,
  COVER_BEHAVIOUR_FIXTURES,
  type CoverFixture,
  SHOP_COVER_FIXTURES,
} from "./cover-fixtures.js";
import { neutralCoverSlide } from "./cover-neutral.js";
import { HEADER_BAND_FADE } from "./cover-slide.js";
import { MarketingCover } from "./marketing-cover.js";

const fixture = (list: readonly CoverFixture[], id: string): CoverFixture => {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`missing fixture ${id}`);
  return found;
};

function renderFixture(item: CoverFixture) {
  return render(<MarketingCover slides={item.slides} label="Featured sales" />);
}

describe("MarketingCover modes", () => {
  it("draws a photograph under a scrim and credits it with a link", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    expect(container.querySelector("[data-cover-mode='photo']")).not.toBeNull();
    expect(container.querySelector("[data-cover-scrim]")).not.toBeNull();
    expect(container.querySelector("[data-cover-credit-band]")).not.toBeNull();
    const credit = screen.getByRole("link", { name: /Estuary, Evening \(detail\)/ });
    expect(credit).toHaveAttribute("href", "#lot-4");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Modern & Contemporary: Online",
    );
  });

  it("draws a plate with no scrim", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "no-cover"));
    expect(container.querySelector("[data-cover-mode='plate']")).not.toBeNull();
    expect(container.querySelector("[data-cover-scrim]")).toBeNull();
  });

  it("keeps the type column off the plate, but lets it run over a photograph", () => {
    const plate = renderFixture(fixture(BID_COVER_FIXTURES, "no-cover"));
    const plateColumn = plate.container.querySelector("h1")?.parentElement;
    expect(plateColumn?.className).toContain("md:max-w-[min(640px,calc(50%-4.5rem))]");
    plate.unmount();
    const photo = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    const photoColumn = photo.container.querySelector("h1")?.parentElement;
    expect(photoColumn?.className).not.toContain("calc(50%-4.5rem)");
  });

  it("draws type only when there are no pictures", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "no-images"));
    expect(container.querySelector("[data-cover-mode='type']")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("sets the title on the type scale for its length", () => {
    renderFixture(fixture(BID_COVER_FIXTURES, "long-title"));
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("md:text-[36px]");
  });

  it("moves the text to the right when the picture says so", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "long-title"));
    expect(container.querySelector("[data-cover-side='right']")).not.toBeNull();
  });

  it("renders every Bid, Shop and behaviour scenario", () => {
    for (const item of [
      ...BID_COVER_FIXTURES,
      ...SHOP_COVER_FIXTURES,
      ...COVER_BEHAVIOUR_FIXTURES,
    ]) {
      const { unmount } = renderFixture(item);
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
      expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
      unmount();
    }
  });
});

describe("failures", () => {
  it("moves to the next source without a message when a photograph fails", () => {
    const { container } = renderFixture(fixture(COVER_BEHAVIOUR_FIXTURES, "photo-fails"));
    expect(container.querySelector("[data-cover-mode='photo']")).not.toBeNull();
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("[data-cover-mode='plate']")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls to type only when no source is left", () => {
    const { container } = renderFixture(fixture(COVER_BEHAVIOUR_FIXTURES, "all-fail"));
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("[data-cover-mode='type']")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("shows a neutral type cover for a data error", () => {
    const { container } = render(
      <MarketingCover
        label="Featured sales"
        slides={[
          neutralCoverSlide({
            title: "Sales can’t be shown right now",
            primary: { label: "Browse sales", href: "/sales" },
          }),
        ]}
      />,
    );
    expect(container.querySelector("[data-cover-mode='type']")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Browse sales" })).toHaveAttribute("href", "/sales");
  });
});

describe("pinned sales", () => {
  it("steps with previous and next, with no autoplay or pause control", () => {
    renderFixture(fixture(BID_COVER_FIXTURES, "pinned"));
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pause|play/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next sale" }));
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The November Room");
    fireEvent.click(screen.getByRole("button", { name: "Previous sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous sale" }));
    expect(screen.getByText("3 of 3")).toBeInTheDocument();
  });

  it("describes itself as a carousel only when there are several", () => {
    const several = renderFixture(fixture(BID_COVER_FIXTURES, "pinned"));
    expect(several.container.querySelector("[aria-roledescription='carousel']")).not.toBeNull();
    several.unmount();
    const one = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    expect(one.container.querySelector("[aria-roledescription='carousel']")).toBeNull();
    expect(screen.queryByRole("button", { name: "Next sale" })).toBeNull();
  });

  it("shows at most three", () => {
    const base = fixture(BID_COVER_FIXTURES, "live").slides[0];
    if (!base) throw new Error("fixture");
    const slides = [1, 2, 3, 4, 5].map((n) => ({ ...base, id: `s${n}` }));
    render(<MarketingCover slides={slides} label="Featured sales" />);
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
  });
});

describe("loading and motion", () => {
  it("fades a still-downloading lazy picture in over its preview", () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => false,
    });
    try {
      const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
      const img = container.querySelector("img") as HTMLImageElement;
      expect(img.getAttribute("loading")).toBe("lazy");
      // The kit fade (image-fade.css) holds a lazy picture back until `opacity-100` marks it drawn.
      expect(img.classList).toContain("lax-image-fade");
      expect(img.classList).not.toContain("opacity-100");
      expect(container.querySelector("[data-cover-blur]")).not.toBeNull();
      fireEvent.load(img);
      expect(img.classList).toContain("opacity-100");
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, "complete", complete);
    }
  });

  it("never hides the first screen's picture, even while it is still downloading", () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => false,
    });
    try {
      const item = fixture(BID_COVER_FIXTURES, "live");
      const { container } = render(
        <MarketingCover slides={item.slides} label="Featured sales" priority />,
      );
      const img = container.querySelector("img") as HTMLImageElement;
      expect(img.getAttribute("loading")).toBe("eager");
      // No utility hides it, and the kit fade only ever holds back `loading="lazy"`.
      expect(img.className).not.toMatch(/(^|\s)opacity-0(\s|$)/);
      expect(img.className).not.toContain("transition-opacity");
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, "complete", complete);
    }
  });

  it("never holds back a picture that has already arrived", () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    try {
      const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
      const img = container.querySelector("img") as HTMLImageElement;
      expect(img.className).toContain("opacity-100");
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, "complete", complete);
    }
  });

  it("settles a picture under 2880px and keeps a sharp one still", () => {
    const soft = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    expect(soft.container.querySelector(".marketing-cover-settle")).not.toBeNull();
    soft.unmount();
    const sharp = fixture(BID_COVER_FIXTURES, "live").slides[0];
    const media = sharp?.media[0];
    if (!sharp || media?.kind !== "photo") throw new Error("fixture");
    const stillMedia = {
      ...media,
      slots: { default: { ...media.slots.default, width: 3600, zoom: 1 } },
    };
    const { container } = render(
      <MarketingCover slides={[{ ...sharp, media: [stillMedia] }]} label="Featured sales" />,
    );
    expect(container.querySelector(".marketing-cover-settle")).toBeNull();
  });

  it("gives the phone one opaque badge on the picture and the status once to screen readers", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    const onPicture = container.querySelector(
      "[data-cover-media] [aria-hidden='true'].md\\:hidden",
    );
    expect(onPicture).toHaveTextContent("Live");
    const media = container.querySelector("[data-cover-media]") as HTMLElement;
    expect(within(media).getAllByText("Live")).toHaveLength(1);
  });

  it("draws the live dot before a live badge, on the page and on the picture, and before no other", () => {
    const live = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    const dots = live.container.querySelectorAll("span.rounded-full.size-1\\.5");
    expect(dots.length).toBe(2);
    live.unmount();
    const upcoming = renderFixture(fixture(BID_COVER_FIXTURES, "upcoming"));
    expect(upcoming.container.querySelectorAll("span.rounded-full.size-1\\.5")).toHaveLength(0);
  });

  it("states where the person stands", () => {
    renderFixture(fixture(BID_COVER_FIXTURES, "approved"));
    expect(screen.getByText("You’re approved to bid in this sale")).toBeInTheDocument();
  });
});

describe("between seasons", () => {
  it("puts the email field before the primary action as one form", () => {
    renderFixture(fixture(BID_COVER_FIXTURES, "between"));
    const field = screen.getByRole("textbox", { name: "Your email address" });
    expect(field).toHaveAttribute("type", "email");
    expect(field).toHaveAttribute("name", "email");
    const form = field.closest("form");
    expect(form).not.toBeNull();
    expect(within(form as HTMLElement).getByRole("button", { name: "Notify me" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it("lists the season on a type cover, as ruled rows", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "no-images"));
    const rows = container.querySelectorAll("[data-cover-seasons] dt");
    expect([...rows].map((row) => row.textContent)).toEqual(["Consign by", "February", "March"]);
  });

  it("leaves the season list for the type cover only", () => {
    const base = fixture(BID_COVER_FIXTURES, "between").slides[0];
    if (!base) throw new Error("fixture");
    const { container } = render(
      <MarketingCover
        label="Featured sales"
        slides={[{ ...base, seasons: [{ label: "February", value: "Modern British" }] }]}
      />,
    );
    expect(container.querySelector("[data-cover-seasons]")).toBeNull();
  });
});

describe("phone order", () => {
  const precedes = (a: Element | null, b: Element | null) =>
    Boolean(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  function ordered(textFirstOnPhone: boolean) {
    const base = fixture(BID_COVER_FIXTURES, "between").slides[0];
    if (!base) throw new Error("fixture");
    const { textFirstOnPhone: _flag, ...rest } = base;
    const slide = textFirstOnPhone ? { ...rest, textFirstOnPhone } : rest;
    const { container } = render(<MarketingCover label="Featured sales" slides={[slide]} />);
    return {
      heading: screen.getByRole("heading", { level: 1 }),
      email: screen.getByRole("textbox", { name: "Your email address" }),
      sell: screen.getByRole("link", { name: "Sell with LAX" }),
      media: container.querySelector("[data-cover-media]"),
    };
  }

  it("puts the type ahead of the picture in the markup when the slide asks for it", () => {
    const { heading, email, sell, media } = ordered(true);
    expect(media).not.toBeNull();
    for (const node of [heading, email, sell]) expect(precedes(node, media)).toBe(true);
  });

  it("under a transparent header, starts the picture below the type and clears the header's fade", () => {
    const base = fixture(BID_COVER_FIXTURES, "between").slides[0];
    if (!base) throw new Error("fixture");
    const { container } = render(
      <MarketingCover
        label="Featured sales"
        headerSignal={<span data-testid="signal" />}
        slides={[{ ...base, textFirstOnPhone: true }]}
      />,
    );
    const root = container.querySelector("[data-cover-mode]");
    expect(root?.className).toContain(`max-md:pt-[calc(var(--header-height)+${HEADER_BAND_FADE})]`);
    expect(container.querySelector("[data-cover-media]")?.className).not.toContain(
      "calc(340px+var(--header-height))",
    );
  });

  it("ignores the flag for a type-only slide", () => {
    const base = fixture(BID_COVER_FIXTURES, "no-images").slides[0];
    if (!base) throw new Error("fixture");
    const { container } = render(
      <MarketingCover label="Featured sales" slides={[{ ...base, textFirstOnPhone: true }]} />,
    );
    expect(container.querySelector("[data-cover-media]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("keeps the picture first otherwise", () => {
    const { heading, media } = ordered(false);
    expect(precedes(media, heading)).toBe(true);
  });
});

/** A clock that follows the test's fake time, in place of the tab's real one. */
function useFakeTimeClock() {
  replaceDefaultClockStore(
    createClockStore({
      source: createClockSource({ wallNow: () => Date.now(), monotonicNow: () => Date.now() }),
    }),
  );
}

describe("the final-hour clock", () => {
  it("counts every second from the visitor's clock, replacing the text in place", () => {
    vi.useFakeTimers();
    useFakeTimeClock();
    try {
      vi.setSystemTime(new Date("2026-11-01T20:17:42Z"));
      const hour = fixture(BID_COVER_FIXTURES, "hour").slides[0];
      if (!hour) throw new Error("fixture");
      const slide = {
        ...hour,
        timeTick: {
          endsAt: "2026-11-01T21:00:00Z",
          template: "Lots close from 21:00 GMT · {time} to the first close",
        },
      };
      render(<MarketingCover slides={[slide]} label="Featured sales" />);
      expect(
        screen.getByText("Lots close from 21:00 GMT · 42:18 to the first close"),
      ).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(
        screen.getByText("Lots close from 21:00 GMT · 42:15 to the first close"),
      ).toBeInTheDocument();
    } finally {
      replaceDefaultClockStore(null);
      vi.useRealTimers();
    }
  });

  describe("a sale's close", () => {
    const close = {
      firstCloseAt: "2026-11-01T21:00:00Z",
      zone: "Europe/London",
      deliveryMode: "online" as const,
      inRoomNow: false,
      external: false,
    };

    function renderClose(startAt: string) {
      vi.useFakeTimers();
      useFakeTimeClock();
      vi.setSystemTime(new Date(startAt));
      const hour = fixture(BID_COVER_FIXTURES, "hour").slides[0];
      if (!hour) throw new Error("fixture");
      const slide = { ...hour, time: "Closes in 2 hours", timeTick: { close } };
      render(<MarketingCover slides={[slide]} label="Featured sales" />);
    }

    it("starts counting seconds as the final hour begins, from the domain rule", () => {
      try {
        renderClose("2026-11-01T19:59:30Z");
        expect(screen.getByText(/^Closes in 1 hour/)).toBeInTheDocument();
        act(() => {
          vi.advanceTimersByTime(31_000);
        });
        expect(screen.getByText("Closes in 59 minutes 59 seconds")).toBeInTheDocument();
        act(() => {
          vi.advanceTimersByTime(2_000);
        });
        expect(screen.getByText("Closes in 59 minutes 57 seconds")).toBeInTheDocument();
      } finally {
        replaceDefaultClockStore(null);
        vi.useRealTimers();
      }
    });

    it("moves on to lots closing now when the close passes, never closes now", () => {
      try {
        renderClose("2026-11-01T20:59:58Z");
        act(() => {
          vi.advanceTimersByTime(4_000);
        });
        expect(screen.getByText("Lots closing now")).toBeInTheDocument();
        expect(screen.queryByText(/closes in 0/i)).toBeNull();
      } finally {
        replaceDefaultClockStore(null);
        vi.useRealTimers();
      }
    });
  });

  it("stops at zero and is not a live region", () => {
    vi.useFakeTimers();
    useFakeTimeClock();
    try {
      vi.setSystemTime(new Date("2026-11-01T20:59:58Z"));
      const hour = fixture(BID_COVER_FIXTURES, "hour").slides[0];
      if (!hour) throw new Error("fixture");
      const slide = {
        ...hour,
        timeTick: { endsAt: "2026-11-01T21:00:00Z", template: "Closing {time}" },
      };
      const { container } = render(<MarketingCover slides={[slide]} label="Featured sales" />);
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.getByText("Closing 00:00")).toBeInTheDocument();
      expect(container.querySelector("[aria-live] .tabular-nums")).toBeNull();
    } finally {
      replaceDefaultClockStore(null);
      vi.useRealTimers();
    }
  });
});

describe("MarketingCover film", () => {
  const film = { src: "https://www.youtube.com/embed/abc?autoplay=1&mute=1", title: "Sale film" };

  function withFilm() {
    const live = fixture(BID_COVER_FIXTURES, "live").slides[0];
    if (!live) throw new Error("fixture");
    return { ...live, film };
  }

  it("loads no player until Play film is pressed", () => {
    const { container } = render(<MarketingCover slides={[withFilm()]} label="Featured sales" />);
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play film" }));
    expect(container.querySelector("iframe")).toHaveAttribute("src", film.src);
    expect(screen.queryByRole("button", { name: "Play film" })).toBeNull();
  });

  it("closes the film and brings the action back", () => {
    const { container } = render(<MarketingCover slides={[withFilm()]} label="Featured sales" />);
    fireEvent.click(screen.getByRole("button", { name: "Play film" }));
    fireEvent.click(screen.getByRole("button", { name: "Close film" }));
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("button", { name: "Play film" })).toBeInTheDocument();
  });

  it("shows no film action on a slide without one", () => {
    renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    expect(screen.queryByRole("button", { name: "Play film" })).toBeNull();
  });
});

describe("a pale plate in the dark theme", () => {
  const paleSlide = (fieldDark?: string) => {
    const base = fixture(BID_COVER_FIXTURES, "no-cover").slides[0];
    const plate = base?.media.find((item) => item.kind === "plate");
    if (!base || !plate) throw new Error("fixture");
    return {
      ...base,
      media: [
        { ...plate, field: "#eee3df", tone: "dark" as const, ...(fieldDark ? { fieldDark } : {}) },
      ],
    };
  };

  it("carries a deep field and switches the type to light", () => {
    const { container } = render(
      <MarketingCover slides={[paleSlide("#2a2523")]} label="Featured" />,
    );
    const cover = container.querySelector("[data-cover-mode='plate']");
    expect(cover).toHaveAttribute("data-cover-swap");
    const field = container.querySelector<HTMLElement>("[data-cover-media] > div > div");
    expect(field?.style.backgroundColor).toBe("rgb(238, 227, 223)");
    expect(field?.style.getPropertyValue("--plate-field-dark")).toBe("#2a2523");
    expect(field?.className).toContain("dark:bg-[var(--plate-field-dark)]!");
    // The light tone's type colours are carried for the dark theme to pick up.
    expect(cover?.getAttribute("style")).toContain("--cover-title-dark");
  });

  it("is unchanged without a deep field, and for a deep plate", () => {
    const pale = render(<MarketingCover slides={[paleSlide()]} label="Featured" />);
    expect(pale.container.querySelector("[data-cover-swap]")).toBeNull();
    pale.unmount();
    const deep = renderFixture(fixture(BID_COVER_FIXTURES, "no-cover"));
    expect(deep.container.querySelector("[data-cover-swap]")).toBeNull();
  });
});

describe("MarketingCover resized pictures", () => {
  const ladder = (src: string, width: number) =>
    `${src}?w=640 640w, ${src}?w=1280 1280w, ${src}?orig=${width} ${width}w`;
  const photo = () => fixture(BID_COVER_FIXTURES, "live");

  it("names resized files for each box, sized to the share of the page the picture is drawn at", () => {
    const { container } = render(
      <MarketingCover slides={photo().slides} label="Featured sales" srcSetFor={ladder} />,
    );
    const sources = [...container.querySelectorAll("source")];
    expect(sources).toHaveLength(2);
    for (const source of sources) {
      expect(source.getAttribute("srcset")).toContain("640w");
      expect(source.getAttribute("sizes")).toMatch(/^\d+(\.\d+)?vw$/);
    }
    const img = container.querySelector("img");
    expect(img?.getAttribute("srcset")).toContain("1280w");
    expect(img?.getAttribute("sizes")).toMatch(/vw$/);
  });

  it("serves the one uploaded file, as before, when the page makes no resized files", () => {
    const { container } = renderFixture(photo());
    const img = container.querySelector("img");
    expect(img?.hasAttribute("srcset")).toBe(false);
    for (const source of container.querySelectorAll("source")) {
      expect(source.getAttribute("srcset")).not.toMatch(/ \d+w/);
      expect(source.hasAttribute("sizes")).toBe(false);
    }
  });

  it("falls back to the original when the resized file is refused, before giving the picture up", () => {
    const { container } = render(
      <MarketingCover slides={photo().slides} label="Featured sales" srcSetFor={ladder} />,
    );
    const img = container.querySelector("img") as HTMLImageElement;
    fireEvent.error(img);
    expect(container.querySelector("img")?.hasAttribute("srcset")).toBe(false);
    expect(container.querySelector("[data-cover-mode='photo']")).not.toBeNull();
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("[data-cover-mode='photo']")).toBeNull();
  });

  it("tells the page, once, which picture fell back to the original", () => {
    const onSrcSetFallback = vi.fn();
    const { container } = render(
      <MarketingCover
        slides={photo().slides}
        label="Featured sales"
        srcSetFor={ladder}
        onSrcSetFallback={onSrcSetFallback}
      />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(onSrcSetFallback).toHaveBeenCalledTimes(1);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(onSrcSetFallback).toHaveBeenCalledTimes(1);
  });

  it("does the same for a plate: its own resized files first, then the original", () => {
    const slides = fixture(BID_COVER_FIXTURES, "no-cover").slides.map((slide) => ({
      ...slide,
      media: slide.media.map((media) =>
        media.kind === "plate"
          ? { ...media, srcSet: "/a?w=256 256w, /a?w=640 640w", sizes: "290px" }
          : media,
      ),
    }));
    const onSrcSetFallback = vi.fn();
    const { container } = render(
      <MarketingCover slides={slides} label="Featured sales" onSrcSetFallback={onSrcSetFallback} />,
    );
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("srcset")).toContain("640w");
    expect(img.getAttribute("sizes")).toBe("290px");
    fireEvent.error(img);
    expect(onSrcSetFallback).toHaveBeenCalledTimes(1);
    expect(container.querySelector("img")?.hasAttribute("srcset")).toBe(false);
    expect(container.querySelector("[data-cover-mode='plate']")).not.toBeNull();
  });
});

describe("MarketingCover under a transparent header", () => {
  const signal = <span data-testid="header-signal" />;
  const slidesOf = (...ids: string[]) =>
    ids.flatMap((id) => fixture(BID_COVER_FIXTURES, id).slides);
  const withSignal = (slides: CoverFixture["slides"]) =>
    render(<MarketingCover slides={slides} label="Featured sales" headerSignal={signal} />);
  const coverRoot = (container: HTMLElement) => container.querySelector("[data-cover-mode]");

  it("pulls a photograph under the header and sends the signal once", () => {
    const { container } = withSignal(slidesOf("live"));
    const cover = coverRoot(container);
    expect(cover).toHaveAttribute("data-cover-mode", "photo");
    expect(cover).toHaveAttribute("data-cover-under-header");
    expect(cover?.className).toContain("-mt-[var(--header-height)]");
    expect(cover?.className).toContain("md:h-[calc(640px+var(--header-height))]");
    expect(container.querySelector("[data-cover-media]")?.className).toContain(
      "h-[calc(340px+var(--header-height))]",
    );
    expect(screen.getAllByTestId("header-signal")).toHaveLength(1);
  });

  it("holds the band steady for the whole header, then fades it, so light type has contrast", () => {
    const { container } = withSignal(slidesOf("live"));
    const band = container.querySelector<HTMLElement>("[data-cover-header-scrim]");
    expect(band).not.toBeNull();
    expect(band?.style.height).toBe("calc(var(--header-height) + 2.75rem)");
    const gradient = band?.style.backgroundImage ?? "";
    // 60% black from the top to the bottom of the header, then transparent 2.75rem further down.
    expect(gradient).toContain("rgb(0 0 0 / 0.6) 0");
    expect(gradient).toContain("rgb(0 0 0 / 0.6) var(--header-height)");
    expect(gradient).toContain("transparent calc(var(--header-height) + 2.75rem)");
  });

  it("leaves a cover that leads with a plate or plain type below the header, with no signal", () => {
    for (const id of ["no-cover", "no-images"]) {
      const { container, unmount } = withSignal(slidesOf(id));
      expect(container.querySelector("[data-cover-under-header]")).toBeNull();
      expect(container.querySelector("[data-cover-header-scrim]")).toBeNull();
      expect(screen.queryByTestId("header-signal")).toBeNull();
      unmount();
    }
  });

  it("keeps one layout when the slides change: decided from the lead slide", () => {
    // Photograph first, plate second: stepping to the plate must not move the page.
    const mixed = slidesOf("live", "no-cover");
    const { container } = withSignal(mixed);
    const lead = coverRoot(container);
    expect(lead).toHaveAttribute("data-cover-under-header");

    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    const second = coverRoot(container);
    expect(second).toHaveAttribute("data-cover-mode", "plate");
    expect(second).toHaveAttribute("data-cover-under-header");
    expect(second?.className).toContain("-mt-[var(--header-height)]");
    expect(second?.className).toContain("md:h-[calc(640px+var(--header-height))]");
    expect(container.querySelector("[data-cover-header-scrim]")).not.toBeNull();
    // The signal belongs to the cover, so it does not come and go with the slide.
    expect(screen.getAllByTestId("header-signal")).toHaveLength(1);
  });

  it("does the opposite for a plate first: no slide goes under the header", () => {
    const mixed = slidesOf("no-cover", "live");
    const { container } = withSignal(mixed);
    expect(container.querySelector("[data-cover-under-header]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(coverRoot(container)).toHaveAttribute("data-cover-mode", "photo");
    expect(container.querySelector("[data-cover-under-header]")).toBeNull();
    expect(screen.queryByTestId("header-signal")).toBeNull();
  });

  it("is unchanged for a page that does not ask for it", () => {
    const { container } = renderFixture(fixture(BID_COVER_FIXTURES, "live"));
    expect(container.querySelector("[data-cover-under-header]")).toBeNull();
    expect(container.querySelector("[data-cover-mode='photo']")?.className).toContain(
      "md:h-[640px]",
    );
  });
});

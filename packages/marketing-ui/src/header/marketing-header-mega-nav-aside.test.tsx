import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MarketingHeaderMegaNav,
  type MarketingMegaNavSection,
} from "./marketing-header-mega-nav.js";

const SECTIONS: MarketingMegaNavSection[] = [
  {
    id: "artists",
    label: "Artists",
    items: [
      { href: "/artists", label: "Browse all artists" },
      { href: "/artists/living", label: "Living artists" },
    ],
    aside: (
      <div>
        <h3>Featured artists</h3>
        <a href="/artists/featured" data-megamenu-link>
          View all featured
        </a>
        <ul>
          <li>
            <a href="/artists/one" data-megamenu-link>
              Artist one
            </a>
          </li>
          <li className="hidden">
            <a href="/artists/two" data-megamenu-link>
              Artist two
            </a>
          </li>
        </ul>
        <a href="/elsewhere">Not a menu link</a>
      </div>
    ),
  },
];

function panel() {
  return within(document.getElementById("site-header-megamenu") as HTMLElement);
}

function openArtists(onPanelLinkClick?: () => void) {
  render(
    <MarketingHeaderMegaNav
      sections={SECTIONS}
      isSectionActive={() => false}
      resetKey="/"
      logo={null}
      trailing={null}
      {...(onPanelLinkClick ? { onPanelLinkClick } : {})}
    />,
  );
  const trigger = screen.getByRole("button", { name: "Artists" });
  fireEvent.click(trigger);
  return { trigger, shelf: panel() };
}

function pressDown() {
  fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
}

const stopNavigation = (event: Event) => event.preventDefault();

describe("MarketingHeaderMegaNav aside", () => {
  beforeEach(() => {
    // jsdom cannot navigate; the click still reaches the panel's handler first.
    document.addEventListener("click", stopNavigation);
  });

  afterEach(() => {
    document.removeEventListener("click", stopNavigation);
    Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility");
  });

  it("puts a Browse heading over the items with the aside beside them", () => {
    const { shelf } = openArtists();
    expect(shelf.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Browse",
      "Featured artists",
    ]);
    expect(shelf.getByRole("link", { name: "Browse all artists" })).toBeInTheDocument();
    expect(shelf.getByRole("link", { name: "Artist one" })).toBeInTheDocument();
  });

  it.each(["Living artists", "View all featured", "Artist one"])(
    "closes the menu from the menu link %s",
    (name) => {
      const { trigger, shelf } = openArtists();
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(shelf.getByRole("link", { name }));
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    },
  );

  it("leaves the menu open for a click that is not on a menu link", () => {
    const { trigger, shelf } = openArtists();
    fireEvent.click(shelf.getByRole("link", { name: "Not a menu link" }));
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("tells the host once when a menu link is used", () => {
    const onPanelLinkClick = vi.fn();
    const { shelf } = openArtists(onPanelLinkClick);
    fireEvent.click(shelf.getByRole("link", { name: "Artist one" }));
    expect(onPanelLinkClick).toHaveBeenCalledTimes(1);
  });

  it("steps Down and Up through the browse links, then the aside's links", () => {
    const { shelf } = openArtists();
    shelf.getByRole("link", { name: "Browse all artists" }).focus();
    pressDown();
    expect(shelf.getByRole("link", { name: "Living artists" })).toHaveFocus();
    pressDown();
    expect(shelf.getByRole("link", { name: "View all featured" })).toHaveFocus();
    pressDown();
    expect(shelf.getByRole("link", { name: "Artist one" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    expect(shelf.getByRole("link", { name: "View all featured" })).toHaveFocus();
  });

  it("skips tiles that CSS hides, so Down never gets stuck on one", () => {
    HTMLElement.prototype.checkVisibility = function (this: HTMLElement) {
      return !this.closest(".hidden");
    };
    const { shelf } = openArtists();
    const last = shelf.getByRole("link", { name: "Artist one" });
    last.focus();
    pressDown();
    expect(last).toHaveFocus();
  });

  it("moves focus to the first link when Down is pressed on a trigger that is already open", () => {
    const { trigger, shelf } = openArtists();
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(shelf.getByRole("link", { name: "Browse all artists" })).toHaveFocus();
  });

  it("leaves focus on the trigger when Down is pressed over a panel with no links", () => {
    render(
      <MarketingHeaderMegaNav
        sections={[{ id: "empty", label: "Empty", items: [] }]}
        isSectionActive={() => false}
        resetKey="/"
        logo={null}
        trailing={null}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Empty" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    // Re-opening with the mouse must not jump into the panel: no stale "focus the first link".
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveFocus();
  });

  it("closes on Escape and returns focus to the trigger from a tile", () => {
    const { trigger, shelf } = openArtists();
    shelf.getByRole("link", { name: "Artist one" }).focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("draws the aside, not the columns, when a section has both", () => {
    render(
      <MarketingHeaderMegaNav
        sections={[
          {
            id: "editions",
            label: "Editions",
            items: [{ href: "/editions", label: "All editions" }],
            columns: [
              { id: "c", title: "Categories", items: [{ href: "/c/prints", label: "Prints" }] },
            ],
            aside: (
              <a href="/c/aside" data-megamenu-link>
                From the aside
              </a>
            ),
          },
        ]}
        isSectionActive={() => false}
        resetKey="/"
        logo={null}
        trailing={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Editions" }));
    const shelf = panel();
    expect(shelf.getByRole("link", { name: "From the aside" })).toBeInTheDocument();
    expect(shelf.getByRole("link", { name: "All editions" })).toBeInTheDocument();
    expect(shelf.queryByRole("link", { name: "Prints" })).toBeNull();
  });
});

import { buildShopPhoneMenuSections } from "@/components/header/header-nav.config";
import { buildShopDesktopMenuSections } from "@/components/header/shop-desktop-sections";
import { describe, expect, it } from "vitest";
import { withShopMenuAsides } from "./merge-shop-menu-asides";

const data = {
  artists: ["A", "B", "C"].map((name) => ({ name, href: `/artists/${name}`, imageUrl: null })),
  categories: [{ label: "Prints", href: "/categories/prints" }],
};
const aside = <div>tiles</div>;

describe("withShopMenuAsides", () => {
  it("returns the sections untouched when no panel has tiles", () => {
    const sections = buildShopDesktopMenuSections(false, data);
    expect(withShopMenuAsides(sections, {})).toEqual(sections);
  });

  it("puts the categories tiles beside Editions' browse links only", () => {
    const [editions] = withShopMenuAsides(buildShopDesktopMenuSections(false, data), {
      editions: aside,
    });
    expect(editions?.aside).toBe(aside);
    expect(editions?.columns).toBeUndefined();
    expect(editions?.items.map((item) => item.label)).toEqual([
      "All editions",
      "Available now",
      "All categories",
    ]);
    expect(editions?.viewAllHref).toBeUndefined();
    expect(editions?.viewAllLabel).toBeUndefined();
  });

  it("opens the Artists panel on its tiles, with one link to the full list", () => {
    const sections = withShopMenuAsides(buildShopDesktopMenuSections(false, null), {
      artists: aside,
    });
    const artists = sections[1];
    expect(artists?.aside).toBe(aside);
    expect(artists?.linkHref).toBeUndefined();
    expect(artists?.items).toEqual([{ href: "/artists", label: "All artists" }]);
  });

  it("does not change the sections the phone menu is built from", () => {
    const phone = buildShopPhoneMenuSections(false, data);
    const before = structuredClone(phone);
    withShopMenuAsides(phone, { editions: aside, artists: aside });
    expect(phone).toEqual(before);
    expect(phone[0]?.items.map((item) => item.label)).toContain("Prints");
    expect(phone[0]?.aside).toBeUndefined();
  });

  it("leaves Merchandise alone", () => {
    const sections = withShopMenuAsides(buildShopDesktopMenuSections(true, data), {
      merchandise: aside,
    });
    expect(sections[2]?.aside).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { BRAND_SURFACES } from "../src/brand-identity.js";
import { laxLockupSvg } from "../src/lockup/lockup.js";
import { loadLaxOgFonts } from "../src/og-fonts.js";
import { LAX_OG_FONT, LAX_OG_IMAGE_SIZE, type LaxOgNode, laxOgImage } from "../src/og-image.js";

function nodes(root: LaxOgNode): LaxOgNode[] {
  const children = root.props.children;
  const list = typeof children === "string" || children === undefined ? [] : [children].flat();
  return [root, ...list.flatMap((child) => nodes(child as LaxOgNode))];
}

function texts(root: LaxOgNode): string[] {
  return nodes(root)
    .map((node) => node.props.children)
    .filter((child): child is string => typeof child === "string");
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("laxOgImage", () => {
  it.each(["bid", "shop", "art", "account"] as const)(
    "draws the %s lockup unchanged on the brand paper",
    (product) => {
      const card = laxOgImage(product);
      expect(card.size).toEqual(LAX_OG_IMAGE_SIZE);
      expect(card.contentType).toBe("image/png");
      expect(card.element.props.style).toMatchObject({
        backgroundColor: BRAND_SURFACES.paper,
        fontFamily: "Montserrat",
      });
      const [lockup] = nodes(card.element).filter((node) => node.type === "img");
      const src = lockup?.props.src ?? "";
      expect(src.startsWith("data:image/svg+xml;base64,")).toBe(true);
      expect(atob(src.split(",")[1] ?? "")).toBe(laxLockupSvg(product, "light"));
    },
  );

  it("names the card after the lockup, or the page and product", () => {
    expect(laxOgImage("art").alt).toBe("lax art");
    expect(laxOgImage("shop", { title: "Prints" }).alt).toBe("Prints · lax shop");
  });

  it("sets the title and description as text", () => {
    const card = laxOgImage("bid", { title: "Spring sale", description: "42 lots, 3 May." });
    expect(texts(card.element)).toEqual(["Spring sale", "42 lots, 3 May."]);
  });

  it("shortens a long title with an ellipsis", () => {
    const [title] = texts(laxOgImage("shop", { title: "Word ".repeat(40) }).element);
    expect(title?.length).toBeLessThanOrEqual(90);
    expect(title?.endsWith("…")).toBe(true);
  });

  it("keeps every lockup inside the card", () => {
    for (const product of ["bid", "shop", "art", "account"] as const) {
      for (const card of [laxOgImage(product), laxOgImage(product, { title: "A page" })]) {
        const [lockup] = nodes(card.element).filter((node) => node.type === "img");
        expect(lockup?.props.width).toBeLessThanOrEqual(LAX_OG_IMAGE_SIZE.width - 160);
      }
    }
  });

  it("sets text that passes AA on the paper", () => {
    const card = laxOgImage("account", { title: "Sign in", description: "One account." });
    const colours = nodes(card.element)
      .map((node) => node.props.style?.color)
      .filter((colour): colour is string => typeof colour === "string");
    expect(colours.length).toBeGreaterThan(1);
    for (const colour of colours) {
      expect(contrast(colour, BRAND_SURFACES.paper)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("loadLaxOgFonts", () => {
  it("loads a static TrueType Montserrat, which Satori can read", async () => {
    const [font] = await loadLaxOgFonts();
    expect(font).toMatchObject({ name: "Montserrat", weight: LAX_OG_FONT.weight, style: "normal" });
    const signature = new DataView(font?.data as ArrayBuffer).getUint32(0);
    expect(signature).toBe(0x00010000);
    expect(await loadLaxOgFonts()).toEqual([font]);
  });
});

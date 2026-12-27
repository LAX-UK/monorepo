import { SITE_TAGLINE } from "@/lib/brand";
import { laxOgImage } from "@auction/branding";
import { loadLaxOgFonts } from "@auction/branding/og-fonts";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";

const card = laxOgImage("bid", { description: SITE_TAGLINE });

export const runtime = "nodejs";
export const alt = card.alt;
export const size = card.size;
export const contentType = card.contentType;

/** The default social card: the product's own lockup on the brand paper, in Montserrat. */
export default async function Image() {
  return new ImageResponse(card.element as unknown as ReactElement, {
    ...card.size,
    fonts: await loadLaxOgFonts(),
  });
}

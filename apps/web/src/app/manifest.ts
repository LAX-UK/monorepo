import {
  SITE_NAME,
  SITE_SHORT_NAME,
  SITE_THEME_COLOR_DARK,
  SITE_THEME_COLOR_LIGHT,
} from "@/lib/brand";
import type { MetadataRoute } from "next";

const APP_ICON_192 = "/favicons/android-chrome-192x192.png";
const APP_ICON_512 = "/favicons/android-chrome-512x512.png";

/**
 * Bid's web app manifest, served at `/manifest.webmanifest`. The install name is the product
 * name from `@auction/branding`, never a company name, so it cannot drift from the rest of Bid.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: SITE_NAME,
    short_name: SITE_SHORT_NAME,
    description: "Fine art auctions in London — curated lots and live bidding.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait-primary",
    background_color: SITE_THEME_COLOR_LIGHT,
    theme_color: SITE_THEME_COLOR_DARK,
    categories: ["shopping", "lifestyle"],
    shortcuts: [
      {
        name: "My bids",
        short_name: "Bids",
        description: "View your active bids",
        url: "/bids",
        icons: [{ src: APP_ICON_192, sizes: "192x192" }],
      },
      {
        name: "Sales",
        short_name: "Sales",
        description: "Browse upcoming auctions",
        url: "/sales",
        icons: [{ src: APP_ICON_192, sizes: "192x192" }],
      },
    ],
    icons: [
      { src: APP_ICON_192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: APP_ICON_512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: APP_ICON_512, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

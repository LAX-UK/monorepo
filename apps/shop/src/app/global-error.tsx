"use client";

import { ShopCommerceButton, ShopCommerceOutlineLink } from "@/components/shop-commerce-button";
import {
  SHOP_THEME_MEDIA_QUERY,
  readShopThemeFromDocument,
  shopThemeIsDark,
} from "@/lib/theme/shop-theme";
import * as Sentry from "@sentry/nextjs";
import { useEffect, useLayoutEffect } from "react";
import { montserrat, outfit } from "./fonts";
// This page replaces the root layout, so it loads the stylesheets its buttons and page frame use.
import "./base.css";
import "./catalogue.css";
import "./elements.css";

export default function ShopGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  // The root layout, which reads the theme cookie, did not run: apply the visitor's theme here.
  useLayoutEffect(() => {
    const prefersDark = window.matchMedia(SHOP_THEME_MEDIA_QUERY).matches;
    document.documentElement.classList.toggle(
      "dark",
      shopThemeIsDark(readShopThemeFromDocument(), prefersDark),
    );
  }, []);
  return (
    <html lang="en" className={`${montserrat.variable} ${outfit.variable}`}>
      <body>
        <main id="main-content" className="shop-page shop-page--error">
          <h1>Something went wrong</h1>
          <p>We could not load the shop. Try again or return home.</p>
          <div className="flex flex-wrap gap-3">
            <ShopCommerceButton type="button" onClick={reset}>
              Try again
            </ShopCommerceButton>
            <ShopCommerceOutlineLink href="/">Return home</ShopCommerceOutlineLink>
          </div>
        </main>
      </body>
    </html>
  );
}

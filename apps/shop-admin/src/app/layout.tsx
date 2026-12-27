import {
  LAX_LANG,
  laxFaviconMetadataIcons,
  laxViewport,
  productTitleTemplate,
} from "@auction/branding";
import { STAFF_THEME_COOKIE, parseStaffTheme, staffThemeHtmlAttributes } from "@auction/staff-ui";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { montserrat, outfit } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: productTitleTemplate("admin"),
  description: "Staff administration for lax art and lax shop",
  icons: laxFaviconMetadataIcons(),
  robots: { index: false, follow: false },
};

export const viewport: Viewport = laxViewport();

export default async function ShopAdminRootLayout({ children }: { children: React.ReactNode }) {
  // The theme is a cookie, so the server renders the chosen scheme and nothing flashes.
  const theme = parseStaffTheme((await cookies()).get(STAFF_THEME_COOKIE)?.value);
  const { className, ...themeAttributes } = staffThemeHtmlAttributes(theme);
  return (
    <html
      lang={LAX_LANG}
      className={[montserrat.variable, outfit.variable, className].filter(Boolean).join(" ")}
      {...themeAttributes}
    >
      <body data-staff-ui="" className="min-h-screen bg-staff-canvas text-staff-fg antialiased">
        {children}
      </body>
    </html>
  );
}

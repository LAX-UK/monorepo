import { EMAIL_PRODUCT_LOGOS, type LaxBrandProduct } from "@auction/branding";
import { Img } from "@react-email/components";
import type { CSSProperties } from "react";
import { HiddenFromOutlook } from "./HiddenFromOutlook.js";
import { darkClass } from "./dark-mode.js";

/**
 * A product's lockup: the light file, which mail apps that darken an email leave legible, and the
 * dark file that takes its place where the email's own dark styles apply.
 */
export function Lockup({ product, style }: { product: LaxBrandProduct; style: CSSProperties }) {
  const logo = EMAIL_PRODUCT_LOGOS[product];
  return (
    <>
      <Img
        alt={logo.alt}
        className={darkClass("logoLight")}
        height={logo.displayHeight}
        src={logo.url}
        srcSet={`${logo.url} 1x, ${logo.url2x} 2x`}
        style={style}
        width={logo.displayWidth}
      />
      <HiddenFromOutlook>
        <img
          alt={logo.alt}
          className={darkClass("logoDark")}
          // Not preloaded: most mail apps never show it.
          fetchPriority="low"
          height={logo.displayHeight}
          src={logo.darkUrl}
          srcSet={`${logo.darkUrl} 1x, ${logo.darkUrl2x} 2x`}
          style={{ ...style, display: "none", maxHeight: 0, overflow: "hidden" }}
          width={logo.displayWidth}
        />
      </HiddenFromOutlook>
    </>
  );
}

/** Layout and colour rules each screenshot has to satisfy, beyond what a snapshot can check. */
import type { Page } from "@playwright/test";

export type ButtonColours = { fill: string; edge: string };

/** Returns what the page breaks. */
export function checkLayout(page: Page, colours: ButtonColours): Promise<string[]> {
  return page.evaluate(({ fill, edge }) => {
    const problems: string[] = [];
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    if (overflow > 0) problems.push(`scrolls sideways by ${overflow}px`);
    for (const img of Array.from(document.images)) {
      if (!img.complete || img.naturalWidth === 0) problems.push(`image not loaded: ${img.src}`);
    }
    const buttons = Array.from(document.querySelectorAll("a")).filter(
      (a) => getComputedStyle(a).backgroundColor === fill,
    );
    // An email that only links, or only has a quiet button, has no primary button to check.
    const wanted = document.querySelector("a.lx-button") !== null;
    if (wanted && buttons.length === 0) problems.push("no primary button found");
    for (const button of buttons) {
      const { borderTopWidth, borderTopStyle, borderTopColor } = getComputedStyle(button);
      if (borderTopWidth !== "1px" || borderTopStyle !== "solid" || borderTopColor !== edge) {
        problems.push(`primary button has no 1px edge (${borderTopWidth} ${borderTopStyle})`);
      }
    }
    return problems;
  }, colours);
}

/**
 * For the designed dark version: every run of text reads at 4.5:1 on what is behind it, nothing
 * but the primary button is left as a light block or line, and only the dark lockup shows.
 */
export function checkDesignedDark(page: Page, buttonFill: string): Promise<string[]> {
  return page.evaluate((fill) => {
    const problems: string[] = [];
    const parse = (value: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
      return { r, g, b, a };
    };
    const luminance = (value: string) => {
      const { r, g, b } = parse(value);
      const [lr = 0, lg = 0, lb = 0] = [r, g, b].map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const behind = (element: Element | null): string => {
      if (!element) return "rgb(255, 255, 255)";
      const colour = getComputedStyle(element).backgroundColor;
      return parse(colour).a === 0 ? behind(element.parentElement) : colour;
    };
    const shown = (element: Element) =>
      element.checkVisibility() && element.closest("[data-skip-in-text]") === null;

    for (const element of Array.from(document.body.querySelectorAll("*"))) {
      if (!shown(element)) continue;
      const style = getComputedStyle(element);
      const name = `<${element.tagName.toLowerCase()}> "${(element.textContent ?? "").trim().slice(0, 40)}"`;
      const hasText = Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
      );
      if (hasText) {
        const pair = [luminance(style.color), luminance(behind(element))].sort((a, b) => a - b);
        const ratio = ((pair[1] ?? 0) + 0.05) / ((pair[0] ?? 0) + 0.05);
        if (ratio < 4.5) problems.push(`${name} reads at ${ratio.toFixed(2)}:1`);
      }
      const isButton = element.closest("a") && behind(element) === fill;
      // Bid's gold rule and the accent marks are meant to stand out.
      const isMark = element.getBoundingClientRect().height <= 8;
      if (isButton || isMark) continue;
      if (parse(style.backgroundColor).a > 0 && luminance(style.backgroundColor) > 0.4) {
        problems.push(`${name} keeps a light background`);
      }
      for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
        const width = Number.parseFloat(style[`border${side}Width`]);
        if (width === 0 || style[`border${side}Style`] === "none") continue;
        const accentRule = element.tagName === "H1" && side === "Top";
        if (!accentRule && luminance(style[`border${side}Color`]) > 0.4) {
          problems.push(`${name} keeps a light ${side.toLowerCase()} border`);
        }
      }
    }

    const lockups = Array.from(document.images).filter(
      (img) => img.src.includes("/email/") && shown(img),
    );
    if (lockups.length !== 1 || !lockups[0]?.src.includes("-email-dark")) {
      problems.push(`shows ${lockups.map((img) => img.src).join(", ") || "no lockup"}`);
    }
    return problems;
  }, buttonFill);
}

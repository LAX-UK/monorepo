/** The colours the page uses, from `@auction/branding/lax-system.css` (the page has no tokens). */
export const GLOBAL_ERROR_PAGE_COLORS = {
  light: {
    page: "#ffffff",
    fg: "#181a1a",
    muted: "#5b5e5e",
    inkHover: "#323535",
    inkPressed: "#000000",
    onInk: "#ffffff",
    controlEdge: "#8a8d8d",
    hover: "rgb(16 18 18 / 0.045)",
  },
  dark: {
    page: "#121414",
    fg: "#ededeb",
    muted: "#a4a7a7",
    inkHover: "#ffffff",
    inkPressed: "#d6d6d4",
    onInk: "#111313",
    controlEdge: "#6e7272",
    hover: "rgb(255 255 255 / 0.055)",
  },
} as const;

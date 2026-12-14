/**
 * The three display sizes every LAX product shares for page and section titles. They are fluid, so
 * a title keeps its rhythm from a 375px phone to a wide desktop. The values live once, as CSS
 * custom properties in `public/brand-primitives.css`; tests/display-type.test.ts keeps this record
 * equal to that file and checks that no app declares the tokens again.
 */
export const DISPLAY_TYPE_SCALE = {
  /** Page titles (Montserrat semibold, 1.2 line height): 60px at 1440. */
  "display-lg": "clamp(2rem, 4.2vw, 3.75rem)",
  /** Secondary page titles: 32px at 1440. */
  "display-md": "clamp(1.5rem, 3vw, 2rem)",
  /** Section titles (Montserrat medium): 40px at 1440. */
  "title-section": "clamp(1.5rem, 2.8vw, 2.5rem)",
} as const;

export type DisplayTypeStep = keyof typeof DISPLAY_TYPE_SCALE;

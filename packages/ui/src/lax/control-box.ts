/**
 * The box of a checkbox or a radio: 16px for staff and 20px in the client workspace, the 3:1
 * control edge on a surface fill, the shared focus ring and the disabled look. The two controls
 * differ only in their corner radius and in how they draw "on", so both build on this one string.
 * The visible box is not the touch target: put it in a row or label of 44px.
 */
export const CONTROL_BOX_CLASS = [
  "peer group inline-grid size-4 shrink-0 place-items-center border bg-lax-surface text-lax-on-ink",
  "in-data-[lax-density=client]:size-5",
  "border-lax-control-edge hover:border-lax-control-edge-hover",
  "transition-[background-color,border-color]",
  "lax-focus",
  "disabled:cursor-not-allowed disabled:border-lax-line disabled:bg-lax-sunken disabled:text-lax-disabled-fg",
].join(" ");

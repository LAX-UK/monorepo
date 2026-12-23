import type { ViewerSlide } from "../viewer-types.js";
import { slideDefinition } from "./slide-registry.js";

/** The strip thumbnail of any slide, drawn by its kind's registry entry. */
export function SlideThumb({ slide }: { slide: ViewerSlide }) {
  const { Thumb } = slideDefinition(slide);
  return <Thumb slide={slide} />;
}

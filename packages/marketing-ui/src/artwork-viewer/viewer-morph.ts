import { flushSync } from "react-dom";

/**
 * Opening the viewer from a page picture: a view transition that grows the picture into the
 * stage, marked `<html data-view-transition="viewer">` for its own rules in `marketing-header.css`.
 * Kept free of the viewer itself (it runs before the viewer's chunk has rendered), and with no
 * dependency beyond React.
 *
 * The page picture and the stage's picture share one transition name. They may never exist at the
 * same time, or the browser abandons the transition: the page picture gives its name up inside
 * the update callback, and the stage's picture takes it from the root marker's CSS rule.
 *
 * Without View Transitions, or under reduced motion, the viewer opens at once and the kit dialog
 * fades it in. Closing never morphs back.
 */

const TRANSITION_NAME = "lax-viewer-picture";

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

/**
 * Whether motion is reduced, resolved as the theme switch does: the in-app setting
 * (`data-reduce-motion`) wins over the operating system's.
 */
export function motionIsReduced(root: HTMLElement = document.documentElement): boolean {
  const override = root.dataset.reduceMotion;
  if (override === "force-reduce") return true;
  if (override === "force-allow") return false;
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isInView(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < innerHeight &&
    rect.left < innerWidth
  );
}

/** Runs `commit` (the state change that mounts the viewer), inside the morph from `from` if it can. */
export function openWithMorph(from: HTMLElement | null | undefined, commit: () => void): void {
  const doc: ViewTransitionDocument = document;
  if (!from || !doc.startViewTransition || motionIsReduced() || !isInView(from)) {
    commit();
    return;
  }
  const root = doc.documentElement;
  const cleanup = () => {
    delete root.dataset.viewTransition;
    from.style.removeProperty("view-transition-name");
  };
  root.dataset.viewTransition = "viewer";
  from.style.setProperty("view-transition-name", TRANSITION_NAME);
  doc
    .startViewTransition(() => {
      from.style.removeProperty("view-transition-name");
      flushSync(commit);
    })
    .finished.then(cleanup, cleanup);
}

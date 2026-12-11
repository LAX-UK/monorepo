"use client";

import dynamic from "next/dynamic";
import type { ArtworkViewerProps } from "./artwork-viewer.js";

/**
 * The viewer as a page uses it: a dynamic import, so nothing of it is in the page's start-up
 * script. It draws nothing until it opens, so there is no loading state to show.
 */
export const ArtworkViewerLazy = dynamic<ArtworkViewerProps>(
  () => import("./artwork-viewer.js").then((module) => module.ArtworkViewer),
  { ssr: false },
);

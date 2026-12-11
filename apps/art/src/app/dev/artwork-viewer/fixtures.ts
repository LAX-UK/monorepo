import type { ViewerCaption, ViewerSlide } from "@auction/marketing-ui/artwork-viewer";

/**
 * The scenarios the artwork viewer's test page can open, each a list of pictures drawn by the
 * fixture picture route (`./image/route.ts`), so the browser tests and the screenshots look the
 * same on every run.
 */
export const VIEWER_SCENARIOS = ["fitted", "loading", "failed", "one", "video"] as const;
export type ViewerScenario = (typeof VIEWER_SCENARIOS)[number];

export const FIXTURE_LABEL = "Evening sky over the Thames";

export const FIXTURE_CAPTION: ViewerCaption = {
  title: FIXTURE_LABEL,
  artist: "Ada Moreau",
  year: "2019",
  medium: "Oil on canvas",
  size: "120 × 90 cm",
};

type PictureOptions = {
  w: number;
  h: number;
  hue: number;
  label: string;
  delay?: number;
  fail?: boolean;
};

/** The address of a fixture picture of the given size. */
export function pictureUrl({ w, h, hue, label, delay, fail }: PictureOptions): string {
  const query = new URLSearchParams({ w: String(w), h: String(h), hue: String(hue), label });
  if (delay) query.set("delay", String(delay));
  if (fail) query.set("fail", "1");
  return `/dev/artwork-viewer/image?${query}`;
}

/** A tiny flat-colour preview, as the stored blur previews are. */
export function blurPreview(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="5"><rect width="8" height="5" fill="hsl(${hue} 40% 55%)"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

/** 4000 x 2500: sharp enough to zoom the full 3x. The fitted picture is a 1200px copy. */
const LARGE: ViewerSlide = {
  kind: "image",
  src: pictureUrl({ w: 1200, h: 750, hue: 210, label: "One" }),
  zoomSrc: pictureUrl({ w: 4000, h: 2500, hue: 210, label: "One" }),
  alt: "Evening sky over the Thames, a wide view",
  width: 4000,
  height: 2500,
  blurDataURL: blurPreview(210),
};

/** 900 x 1200, under 2000px wide: it zooms less, so its pixels never show blurred. */
const SMALL_PORTRAIT: ViewerSlide = {
  kind: "image",
  src: pictureUrl({ w: 900, h: 1200, hue: 20, label: "Two" }),
  alt: "Evening sky over the Thames, a portrait detail",
  width: 900,
  height: 1200,
  blurDataURL: blurPreview(20),
};

const MID: ViewerSlide = {
  kind: "image",
  src: pictureUrl({ w: 1200, h: 800, hue: 140, label: "Three" }),
  zoomSrc: pictureUrl({ w: 2400, h: 1600, hue: 140, label: "Three" }),
  alt: "Evening sky over the Thames, the frame",
  width: 2400,
  height: 1600,
  blurDataURL: blurPreview(140),
};

const SCENARIO_SLIDES: Record<ViewerScenario, ViewerSlide[]> = {
  fitted: [
    LARGE,
    SMALL_PORTRAIT,
    MID,
    { kind: "wall", scale: { heightCm: 90, widthCm: 120 }, imageSrc: null },
  ],
  // The first picture is held back by the server for 30 seconds, so its loading state can be seen.
  loading: [
    {
      ...LARGE,
      src: pictureUrl({ w: 1200, h: 750, hue: 210, label: "One", delay: 30000 }),
    },
  ],
  failed: [{ ...LARGE, src: pictureUrl({ w: 1200, h: 750, hue: 210, label: "One", fail: true }) }],
  one: [LARGE],
  video: [
    {
      kind: "video",
      src: "/dev/artwork-viewer/video",
      poster: pictureUrl({ w: 1280, h: 720, hue: 260, label: "Film" }),
      caption: "The studio, 2019",
    },
  ],
};

export function slidesFor(scenario: ViewerScenario): ViewerSlide[] {
  return SCENARIO_SLIDES[scenario];
}

export function parseScenario(value: string | string[] | undefined): ViewerScenario {
  const first = Array.isArray(value) ? value[0] : value;
  return VIEWER_SCENARIOS.find((name) => name === first) ?? "fitted";
}

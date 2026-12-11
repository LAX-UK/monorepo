import { isViewerFixtureAvailable } from "../fixture-gate";
import { parsePictureSpec, pictureSvg } from "./picture-svg";

export const dynamic = "force-dynamic";

const MAX_DELAY_MS = 60_000;

/**
 * A fixture picture for the artwork viewer's test page: `w`, `h`, `hue` and `label` draw it,
 * `delay` (ms) holds the response back so a loading state can be looked at, and `fail=1` answers
 * 404 so a failed one can. Development and test runs only (see `fixture-gate.ts`).
 */
export async function GET(request: Request) {
  if (!isViewerFixtureAvailable()) return new Response("Not found", { status: 404 });
  const query = new URL(request.url).searchParams;
  if (query.get("fail") === "1") return new Response("Not found", { status: 404 });
  const delay = Math.min(
    MAX_DELAY_MS,
    Math.max(0, Number.parseInt(query.get("delay") ?? "0", 10) || 0),
  );
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  return new Response(pictureSvg(parsePictureSpec(query)), {
    headers: { "content-type": "image/svg+xml", "cache-control": "no-store" },
  });
}

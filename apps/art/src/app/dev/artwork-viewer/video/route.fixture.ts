import { isViewerFixtureAvailable } from "../fixture-gate";
import { FIXTURE_VIDEO_BASE64 } from "./fixture-video";

export const dynamic = "force-dynamic";

/** The fixture film for the artwork viewer's test page. Development and test runs only. */
export function GET() {
  if (!isViewerFixtureAvailable()) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(FIXTURE_VIDEO_BASE64, "base64"), {
    headers: { "content-type": "video/mp4", "cache-control": "no-store" },
  });
}

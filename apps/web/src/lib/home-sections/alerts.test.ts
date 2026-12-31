import { buildAlerts } from "@/lib/home-sections/alerts";
import { bidThumbSrcSet } from "@/lib/media/bid-image-src-set";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const srcs = (alerts: ReturnType<typeof buildAlerts>) => alerts.thumbnails.map((t) => t.src);

const MEDIA = "https://media.example.test";

describe("buildAlerts", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", MEDIA);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("keeps the first three distinct photographs of one source", () => {
    const alerts = buildAlerts([["/a.jpg", "/a.jpg", "/b.jpg", null, "/c.jpg", "/d.jpg"]]);
    expect(srcs(alerts)).toEqual(["/a.jpg", "/b.jpg", "/c.jpg"]);
  });

  it("takes only the first source when it has enough", () => {
    expect(srcs(buildAlerts([["/a", "/b", "/c"], ["/d"]]))).toEqual(["/a", "/b", "/c"]);
  });

  it("tops up from the next sources in order, up to three", () => {
    expect(srcs(buildAlerts([["/a"], [], ["/b", "/c", "/d"], ["/e"]]))).toEqual(["/a", "/b", "/c"]);
  });

  it("does not repeat a picture a later source also has", () => {
    expect(
      srcs(
        buildAlerts([
          ["/a", "/b"],
          ["/b", "/a", "/c"],
        ]),
      ),
    ).toEqual(["/a", "/b", "/c"]);
  });

  it("has no thumbnails when no source has a photograph", () => {
    expect(buildAlerts([[null, undefined, ""], []]).thumbnails).toEqual([]);
    expect(buildAlerts([]).thumbnails).toEqual([]);
  });

  it("turns a stored file key into a media URL the thumbnail can be resized from", () => {
    const [src] = srcs(buildAlerts([["uploads/pending/categories/staff/picture.jpg"]]));
    expect(src).toBe(`${MEDIA}/uploads/pending/categories/staff/picture.jpg`);
    expect(bidThumbSrcSet(src)).not.toBe("");
  });

  it("does not repeat a picture named once by key and once by URL", () => {
    expect(srcs(buildAlerts([["a.jpg"], [`${MEDIA}/a.jpg`]]))).toEqual([`${MEDIA}/a.jpg`]);
  });

  it("skips a key that cannot be turned into a URL", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    expect(srcs(buildAlerts([["uploads/a.jpg", "/b.jpg"]]))).toEqual(["/b.jpg"]);
  });
});

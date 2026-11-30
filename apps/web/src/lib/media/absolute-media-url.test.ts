import { beforeEach, describe, expect, it } from "vitest";
import { absoluteMediaUrl } from "./absolute-media-url";

const BASE = "https://bid.example.test";

describe("absoluteMediaUrl", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  });

  it("anchors root-relative paths to the site origin", () => {
    expect(absoluteMediaUrl("/images/x.jpg", BASE)).toBe(`${BASE}/images/x.jpg`);
  });

  it("resolves bare keys against the media base and passes absolute URLs through", () => {
    expect(absoluteMediaUrl("uploads/a.jpg", BASE)).toBe(
      "https://media.example.test/uploads/a.jpg",
    );
    expect(absoluteMediaUrl("https://cdn.example.test/a.jpg?w=1", BASE)).toBe(
      "https://cdn.example.test/a.jpg?w=1",
    );
  });

  it("drops blank, data: and blob: sources", () => {
    expect(absoluteMediaUrl("  ", BASE)).toBeNull();
    expect(absoluteMediaUrl(undefined, BASE)).toBeNull();
    expect(absoluteMediaUrl("data:image/png;base64,AAAA", BASE)).toBeNull();
    expect(absoluteMediaUrl("blob:https://x.test/1", BASE)).toBeNull();
  });
});

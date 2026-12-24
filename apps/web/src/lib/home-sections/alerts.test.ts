import { buildAlerts } from "@/lib/home-sections/alerts";
import { describe, expect, it } from "vitest";

const srcs = (alerts: ReturnType<typeof buildAlerts>) => alerts.thumbnails.map((t) => t.src);

describe("buildAlerts", () => {
  it("keeps the first three distinct photographs of one source", () => {
    const alerts = buildAlerts([["a.jpg", "a.jpg", "b.jpg", null, "c.jpg", "d.jpg"]]);
    expect(srcs(alerts)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it("takes only the first source when it has enough", () => {
    expect(srcs(buildAlerts([["a", "b", "c"], ["d"]]))).toEqual(["a", "b", "c"]);
  });

  it("tops up from the next sources in order, up to three", () => {
    expect(srcs(buildAlerts([["a"], [], ["b", "c", "d"], ["e"]]))).toEqual(["a", "b", "c"]);
  });

  it("does not repeat a picture a later source also has", () => {
    expect(
      srcs(
        buildAlerts([
          ["a", "b"],
          ["b", "a", "c"],
        ]),
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("has no thumbnails when no source has a photograph", () => {
    expect(buildAlerts([[null, undefined, ""], []]).thumbnails).toEqual([]);
    expect(buildAlerts([]).thumbnails).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { relativeSeeOther } from "./relative-redirect";

describe("relativeSeeOther", () => {
  it("answers 303 with a path-only Location", () => {
    const res = relativeSeeOther("/unsubscribe", { params: { t: "abc.def" } });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/unsubscribe?t=abc.def");
  });

  it("keeps the fragment and skips empty params", () => {
    const res = relativeSeeOther("/", { params: { alerts: "invalid", t: null }, hash: "alerts" });
    expect(res.headers.get("location")).toBe("/?alerts=invalid#alerts");
  });

  it("never carries a host", () => {
    const location = relativeSeeOther("/x", { params: { a: "1" } }).headers.get("location") ?? "";
    expect(location.startsWith("/")).toBe(true);
    expect(location).not.toContain("//");
  });
});

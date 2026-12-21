import { worksRedirectFor } from "@/lib/navigation/works-redirect";
import { describe, expect, it } from "vitest";

describe("worksRedirectFor", () => {
  it.each([
    [{ item: "payment:1" }, "/admin/works?item=payment%3A1"],
    [{ area: "finance" }, "/admin/works?area=finance"],
    [{ assignment: "mine" }, "/admin/works?assignment=mine"],
  ])("sends %j to Works", (query, to) => {
    expect(worksRedirectFor(query)).toBe(to);
  });

  it("keeps the whole query, in order", () => {
    expect(worksRedirectFor({ area: "finance", assignment: "mine", period: "7", item: "x" })).toBe(
      "/admin/works?area=finance&assignment=mine&period=7&item=x",
    );
  });

  it("keeps a repeated key", () => {
    expect(worksRedirectFor({ area: ["finance", "clients"] })).toBe(
      "/admin/works?area=finance&area=clients",
    );
  });

  it("leaves Home alone with no query, or a query that is not the queue's", () => {
    expect(worksRedirectFor({})).toBeNull();
    expect(worksRedirectFor({ impersonation_end_warning: "1" })).toBeNull();
    expect(worksRedirectFor({ item: undefined })).toBeNull();
  });

  it("keeps Home on /admin?period=7, the period menu's own address", () => {
    expect(worksRedirectFor({ period: "7" })).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { toApiCookieHeader } from "./api-cookie-header";

afterEach(() => vi.unstubAllEnvs());

describe("toApiCookieHeader", () => {
  it("returns the header untouched when no prefix is set", () => {
    const header = "lax_acting_legal_entity_id=abc; __Host-lax-bid-session=s; x=1";
    expect(toApiCookieHeader(header)).toBe(header);
  });

  it("hands the API canonical names when a prefix is set", () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    expect(
      toApiCookieHeader(
        "lax-test-lax_acting_legal_entity_id=abc; __Host-lax-test-lax-bid-session=s; _ga=GA1.2; other=x=y",
      ),
    ).toBe("lax_acting_legal_entity_id=abc; __Host-lax-bid-session=s; _ga=GA1.2; other=x=y");
  });

  describe("with a prefix set, a cookie without it is not this environment's", () => {
    const prefixed = "lax-test-lax_acting_legal_entity_id=test";
    const live = "lax_acting_legal_entity_id=live";

    it("drops a same-named unprefixed cookie that comes first", () => {
      vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
      expect(toApiCookieHeader(`${live}; ${prefixed}; _ga=GA1.2`)).toBe(
        "lax_acting_legal_entity_id=test; _ga=GA1.2",
      );
    });

    it("drops a same-named unprefixed cookie that comes last", () => {
      vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
      expect(toApiCookieHeader(`${prefixed}; _ga=GA1.2; ${live}`)).toBe(
        "lax_acting_legal_entity_id=test; _ga=GA1.2",
      );
    });

    it("drops a live Better Auth cookie, with its marker, when the test one is present", () => {
      vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
      expect(
        toApiCookieHeader(
          "__Secure-better-auth.session_token=live; __Secure-lax-test-better-auth.session_token=test",
        ),
      ).toBe("__Secure-better-auth.session_token=test");
    });

    it("does not forward a live platform cookie when the test one is absent", () => {
      vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
      expect(toApiCookieHeader(`${live}; __Secure-better-auth.session_token=live; _ga=GA1.2`)).toBe(
        "_ga=GA1.2",
      );
    });

    it("keeps a value that contains equals signs", () => {
      vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
      expect(toApiCookieHeader("lax-test-lax_tz=Europe/London; x=a=b==")).toBe(
        "lax_tz=Europe/London; x=a=b==",
      );
    });
  });
});

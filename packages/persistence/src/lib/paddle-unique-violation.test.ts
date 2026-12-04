import { describe, expect, it } from "vitest";
import { isPaddleUniqueViolation } from "./paddle-unique-violation.js";

const violation = (constraint: string, extra: object = {}) => ({
  code: "23505",
  constraint,
  message: `duplicate key value violates unique constraint "${constraint}"`,
  ...extra,
});

describe("isPaddleUniqueViolation", () => {
  it.each(["sale_paddle_sale_id_paddle_number_pk", "sale_registration_sale_paddle_uid"])(
    "recognises the %s key",
    (constraint) => {
      expect(isPaddleUniqueViolation(violation(constraint))).toBe(true);
    },
  );

  it("follows a driver error wrapped by the query layer", () => {
    expect(
      isPaddleUniqueViolation(
        Object.assign(new Error("Failed query"), {
          cause: violation("sale_registration_sale_paddle_uid"),
        }),
      ),
    ).toBe(true);
  });

  it("does not treat the one-held-number-per-registration index as a paddle conflict", () => {
    expect(isPaddleUniqueViolation(violation("sale_paddle_held_registration_uidx"))).toBe(false);
  });

  it("does not treat an unrelated key whose name mentions paddle as one", () => {
    expect(isPaddleUniqueViolation(violation("paddle_notes_unique"))).toBe(false);
  });

  it("ignores other errors", () => {
    expect(isPaddleUniqueViolation(null)).toBe(false);
    expect(isPaddleUniqueViolation(new Error("boom"))).toBe(false);
    expect(
      isPaddleUniqueViolation({
        code: "23503",
        constraint: "sale_paddle_sale_id_paddle_number_pk",
      }),
    ).toBe(false);
  });
});

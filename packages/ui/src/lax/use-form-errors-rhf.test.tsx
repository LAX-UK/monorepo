import { renderHook } from "@testing-library/react";
import type { FieldErrors } from "react-hook-form";
import { describe, expect, it } from "vitest";
import {
  RHF_FALLBACK_MESSAGE,
  flattenRhfErrors,
  rhfErrorItems,
  useRhfFormErrors,
} from "./use-form-errors-rhf.js";

const err = (message?: string) => ({ type: "required", ...(message ? { message } : {}), ref: {} });
/** RHF errors as a form would hand them over. */
const E = (errors: object) => errors as FieldErrors;

describe("use-form-errors-rhf", () => {
  it("returns nothing for empty errors", () => {
    expect(flattenRhfErrors({})).toEqual([]);
    expect(flattenRhfErrors(undefined)).toEqual([]);
    const { result } = renderHook(() =>
      useRhfFormErrors({ errors: E({}), fieldNames: ["a", "b"] }),
    );
    expect(result.current.items).toEqual([]);
    expect(result.current.messageOf("a")).toBeNull();
  });

  it("orders by page order, not by the order RHF reports", () => {
    const items = rhfErrorItems({
      errors: E({ email: err("Enter email"), name: err("Enter name") }),
      fieldNames: ["name", "email"],
    });
    expect(items.map((i) => i.item.fieldId)).toEqual(["name", "email"]);
  });

  it("keeps unlisted fields after listed ones, in reported order", () => {
    const items = rhfErrorItems({
      errors: E({ z: err("z"), a: err("a"), name: err("n") }),
      fieldNames: ["name"],
    });
    expect(items.map((i) => i.name)).toEqual(["name", "z", "a"]);
  });

  it("flattens nested objects and arrays to dotted names", () => {
    const flat = flattenRhfErrors({
      address: { postcode: err("Enter postcode") },
      items: [undefined, { name: err("Enter item") }],
    });
    expect(flat).toEqual([
      { name: "address.postcode", message: "Enter postcode" },
      { name: "items.1.name", message: "Enter item" },
    ]);
  });

  it("orders nested names under their parent and maps ids", () => {
    const items = rhfErrorItems({
      errors: E({ items: [{ name: err("x") }], title: err("t") }),
      fieldNames: ["title", "items"],
      fieldId: (n) => `f-${n.replaceAll(".", "-")}`,
    });
    expect(items.map((i) => i.item.fieldId)).toEqual(["f-title", "f-items-0-name"]);
  });

  it("falls back when a rule has no message", () => {
    expect(flattenRhfErrors({ a: err() })[0]?.message).toBe(RHF_FALLBACK_MESSAGE);
    expect(flattenRhfErrors({ a: err() }, "Fix this")[0]?.message).toBe("Fix this");
  });

  it("applies the one-field rule: inline only, no summary", () => {
    const { result } = renderHook(() =>
      useRhfFormErrors({ errors: E({ email: err("Enter email") }), fieldNames: ["email"] }),
    );
    expect(result.current.showSummary).toBe(false);
    expect(result.current.summary).toEqual([]);
    expect(result.current.messageOf("email")).toBe("Enter email");
  });

  it("applies the two-field rule: summary and inline", () => {
    const { result } = renderHook(() =>
      useRhfFormErrors({
        errors: E({ a: err("A"), b: err("B") }),
        fieldNames: ["a", "b"],
      }),
    );
    expect(result.current.showSummary).toBe(true);
    expect(result.current.summary).toEqual([
      { fieldId: "a", message: "A" },
      { fieldId: "b", message: "B" },
    ]);
    expect(result.current.messageOf("b")).toBe("B");
  });

  it("keeps a child field named type, message, ref or types", () => {
    const flat = flattenRhfErrors({
      address: { type: err("Enter type"), line1: err("Enter line 1") },
      note: { message: err("Enter message"), ref: err("Enter ref"), types: err("Enter types") },
    });
    expect(flat).toEqual([
      { name: "address.type", message: "Enter type" },
      { name: "address.line1", message: "Enter line 1" },
      { name: "note.message", message: "Enter message" },
      { name: "note.ref", message: "Enter ref" },
      { name: "note.types", message: "Enter types" },
    ]);
  });

  it("still reads a leaf's own metadata as one error", () => {
    const flat = flattenRhfErrors({
      a: {
        type: "required",
        message: "A",
        ref: { type: "text", name: "a" },
        types: { required: "A" },
      },
    });
    expect(flat).toEqual([{ name: "a", message: "A" }]);
  });

  it("reports an array's root error as the group plus its children", () => {
    const flat = flattenRhfErrors({
      items: {
        root: { type: "min", message: "Add at least 2 items" },
        0: { name: err("Enter item") },
      },
    });
    expect(flat).toEqual([
      { name: "items", message: "Add at least 2 items" },
      { name: "items.0.name", message: "Enter item" },
    ]);
  });

  it("reports object-level message and type with children", () => {
    const flat = flattenRhfErrors({
      items: Object.assign([{ name: err("Enter item") }], { type: "min", message: "Too few" }),
      range: { type: "validate", message: "Bad range", from: err("Enter from") },
    });
    expect(flat).toEqual([
      { name: "items", message: "Too few" },
      { name: "items.0.name", message: "Enter item" },
      { name: "range", message: "Bad range" },
      { name: "range.from", message: "Enter from" },
    ]);
  });

  it("puts errors.root first as form-level items with no field id", () => {
    const errors = E({
      email: err("Enter email"),
      root: {
        type: "server",
        message: "Try again later",
        serverError: { type: "server", message: "503" },
      },
    });
    const items = rhfErrorItems({ errors, fieldNames: ["email"] });
    expect(items.map((i) => i.item)).toEqual([
      { message: "Try again later" },
      { message: "503" },
      { fieldId: "email", message: "Enter email" },
    ]);
    const withForm = rhfErrorItems({ errors, fieldNames: ["email"], formId: "signup" });
    expect(withForm[0]?.item).toEqual({ fieldId: "signup", message: "Try again later" });
    const { result } = renderHook(() => useRhfFormErrors({ errors, fieldNames: ["email", "x"] }));
    expect(result.current.messageOf("root.serverError")).toBe("503");
  });

  it("does not expose the single-field focus controls it never configures", () => {
    const { result } = renderHook(() =>
      useRhfFormErrors({ errors: E({ a: err("a") }), fieldNames: ["a", "b"] }),
    );
    expect(Object.keys(result.current)).not.toEqual(
      expect.arrayContaining(["fail", "failedSubmits", "announce"]),
    );
    for (const key of ["fail", "failedSubmits", "announce"]) {
      expect(key in result.current).toBe(false);
    }
    expect(result.current.summary).toHaveLength(1);
  });
});

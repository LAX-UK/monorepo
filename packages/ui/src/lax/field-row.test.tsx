import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FieldRow } from "./field-row.js";
import { Field } from "./field.js";
import { TextInput } from "./input.js";

describe("FieldRow", () => {
  it("leaves a lone Field's markup as it was: no row attributes, the same stack classes", () => {
    const { container } = render(
      <Field label="Name" description="As on the passport">
        <TextInput />
      </Field>,
    );
    expect(container.querySelector("[data-lax-row-field]")).toBeNull();
    expect(container.querySelector("[data-lax-slot]")).toBeNull();
    expect((container.firstElementChild as HTMLElement).className).toBe(
      "flex min-w-0 flex-col gap-1.5 lax-field",
    );
  });

  it("marks each part of a Field placed in a row, with the same ids and wiring", () => {
    const { container } = render(
      <FieldRow>
        <Field label="Type">
          <TextInput />
        </Field>
        <Field
          label="Label"
          optional
          description="Shown instead of the file name."
          error="Too long"
        >
          <TextInput />
        </Field>
      </FieldRow>,
    );
    const fields = container.querySelectorAll("[data-lax-row-field]");
    expect(fields).toHaveLength(2);
    const slots = [...(fields[1] as Element).querySelectorAll("[data-lax-slot]")].map((el) =>
      el.getAttribute("data-lax-slot"),
    );
    expect(slots).toEqual(["header", "label", "description", "control", "error"]);
    const input = screen.getByLabelText(/^Label/);
    expect(input).toHaveAccessibleDescription("Shown instead of the file name. Too long");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("keeps a hidden label out of the grid", () => {
    const { container } = render(
      <FieldRow>
        <Field label="Search" labelHidden>
          <TextInput />
        </Field>
      </FieldRow>,
    );
    const header = container.querySelector('[data-lax-slot="header"]');
    expect(header).toHaveAttribute("data-label-hidden");
    expect(header?.className).toContain("sr-only");
  });

  it("takes the column count and the breakpoint", () => {
    const { container } = render(
      <FieldRow columns={3} from="md">
        <Field label="A">
          <TextInput />
        </Field>
      </FieldRow>,
    );
    const row = container.querySelector(".lax-field-row") as HTMLElement;
    expect(row.dataset.from).toBe("md");
    expect(row.style.getPropertyValue("--lax-row-columns")).toBe("3");
  });

  it("does not place a Field nested inside another Field's control on the row", () => {
    const { container } = render(
      <FieldRow>
        <Field label="Outer">
          <Field label="Inner">
            <TextInput />
          </Field>
        </Field>
      </FieldRow>,
    );
    expect(container.querySelectorAll("[data-lax-row-field]")).toHaveLength(1);
  });
});

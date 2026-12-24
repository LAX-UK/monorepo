import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field, TextInput } from "./index.js";

describe("Field", () => {
  it("puts a labelAside beside the label without making it part of the control's name", () => {
    render(
      <Field label="Reply to Alex" labelAside={<span>Jo is writing a reply</span>}>
        <TextInput />
      </Field>,
    );
    expect(screen.getByLabelText("Reply to Alex")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Jo is writing/)).toBeNull();
    expect(screen.getByText("Jo is writing a reply")).toBeInTheDocument();
  });

  it("announces the error with the control and sets it at 13/20 for client density", () => {
    render(
      <Field label="Email" error="Enter your email address">
        <TextInput />
      </Field>,
    );
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter your email address");
    const message = screen.getByText("Enter your email address");
    expect(message).toHaveClass("lax-field-error");
    const css = readFileSync(resolve(import.meta.dirname, "form-errors.css"), "utf8");
    expect(css).toMatch(
      /\[data-lax-density="client"\] \.lax-field-error \{[^}]*font-size: var\(--lax-text-13\);[^}]*line-height: 1\.25rem/,
    );
  });

  it("carries the danger bar for an errored field, drawn from its invalid control", () => {
    const { container } = render(
      <Field label="Email" error="Enter your email address">
        <TextInput />
      </Field>,
    );
    expect(container.firstElementChild).toHaveClass("lax-field");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    const css = readFileSync(resolve(import.meta.dirname, "form-errors.css"), "utf8");
    expect(container.firstElementChild).toHaveAttribute("data-invalid", "");
    expect(css).toMatch(
      /\.lax-field\[data-invalid\] \{[^}]*border-left: 3px solid var\(--lax-danger\)/,
    );
  });

  it("keeps a hidden label available to assistive technology", () => {
    render(
      <Field label="Email address" labelHidden>
        <TextInput />
      </Field>,
    );
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByText("Email address").parentElement?.className).toContain("sr-only");
  });
});

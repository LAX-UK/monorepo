import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ErrorSummary, Field, TextInput } from "./index.js";

const ERRORS = [
  { fieldId: "email", message: "Enter your email address" },
  { fieldId: "message", message: "Enter your message" },
];

describe("ErrorSummary", () => {
  it("renders nothing without errors", () => {
    const { container } = render(<ErrorSummary errors={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows an item without a field id as plain text, not a link", () => {
    render(<ErrorSummary errors={[{ message: "Try again later" }, ...ERRORS]} />);
    expect(screen.getByText("Try again later")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Try again later" })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("is an alert named by its title and lists each message as a link to its field", () => {
    render(<ErrorSummary errors={ERRORS} />);
    expect(screen.getByRole("alert", { name: "There is a problem" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Enter your email address" })).toHaveAttribute(
      "href",
      "#email",
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("draws each link as a block that wraps within its own box, so the underline stays inside the line", () => {
    const css = readFileSync(resolve(import.meta.dirname, "form-errors.css"), "utf8");
    expect(css).toMatch(/\.lax-error-summary__link \{[^}]*display: block;[^}]*max-width: 100%/);
    expect(css).toMatch(/text-underline-offset: 0\.2em/);
    render(<ErrorSummary errors={ERRORS} />);
    const link = screen.getByRole("link", { name: "Enter your email address" });
    expect(link).toHaveClass("lax-error-summary__link");
  });

  it("takes focus when it appears", () => {
    render(<ErrorSummary errors={ERRORS} />);
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it("does not take focus before the first submit (key 0)", () => {
    render(<ErrorSummary errors={ERRORS} focusKey={0} />);
    expect(screen.getByRole("alert")).not.toHaveFocus();
  });

  it("is framed in the danger colour with a heavier left edge, links in the danger text colour", () => {
    render(<ErrorSummary errors={ERRORS} />);
    expect(screen.getByRole("alert")).toHaveClass("lax-error-summary");
    const css = readFileSync(resolve(import.meta.dirname, "form-errors.css"), "utf8");
    expect(css).toMatch(
      /\.lax-error-summary \{[^}]*border: 1px solid var\(--lax-danger\);[^}]*border-left-width: 4px/,
    );
    expect(css).toMatch(/\.lax-error-summary__link \{[^}]*color: var\(--lax-danger-fg\)/);
  });

  it("takes focus once per failed submit, not each time the errors change", () => {
    const { rerender } = render(<ErrorSummary errors={ERRORS} focusKey={1} />);
    screen.getByRole("alert").blur();
    rerender(<ErrorSummary errors={ERRORS.slice(0, 1)} focusKey={1} />);
    expect(screen.getByRole("alert")).not.toHaveFocus();
    rerender(<ErrorSummary errors={ERRORS} focusKey={2} />);
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it("moves focus to the field when a line is chosen", () => {
    render(
      <>
        <ErrorSummary errors={ERRORS} />
        <Field label="Email" error="Enter your email address" id="email">
          <TextInput />
        </Field>
      </>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Enter your email address" }));
    expect(screen.getByLabelText("Email")).toHaveFocus();
  });
});

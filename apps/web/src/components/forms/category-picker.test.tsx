import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CategoryPicker } from "./category-picker";

describe("CategoryPicker trigger", () => {
  it("is a boxed field, like the inputs around it in the sell form", () => {
    render(<CategoryPicker categories={[]} value={[]} onChange={vi.fn()} />);
    const triggers = screen.getAllByRole("button", { name: /select categories/i });
    expect(triggers.length).toBeGreaterThan(0);
    for (const trigger of triggers) {
      expect(trigger).toHaveClass("border", "border-input-border", "rounded-md");
      expect(trigger.className).not.toMatch(/border-b |rounded-none|uppercase|text-2xl/);
    }
  });

  it("hands the overlay its open handlers, so a click opens the list", () => {
    render(<CategoryPicker categories={[]} value={[]} onChange={vi.fn()} />);
    for (const trigger of screen.getAllByRole("button", { name: /select categories/i })) {
      // Radix sets these on the trigger only when its props reach the button.
      expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    }
  });
});

describe("CategoryPicker field wiring", () => {
  it("puts the id on exactly one trigger, so a label or error link can reach it", () => {
    render(
      <CategoryPicker
        id="sell-field-categoryIds-form-item"
        categories={[]}
        value={[]}
        onChange={vi.fn()}
      />,
    );
    const target = document.getElementById("sell-field-categoryIds-form-item");
    expect(target).not.toBeNull();
    expect(target?.tagName).toBe("BUTTON");
    expect(document.querySelectorAll("#sell-field-categoryIds-form-item")).toHaveLength(1);
  });

  it("forwards aria-invalid and aria-describedby to the triggers", () => {
    render(
      <CategoryPicker
        id="cats"
        aria-invalid
        aria-describedby="cats-error"
        categories={[]}
        value={[]}
        onChange={vi.fn()}
      />,
    );
    for (const trigger of screen.getAllByRole("button", { name: /select categories/i })) {
      expect(trigger).toHaveAttribute("aria-invalid", "true");
      expect(trigger).toHaveAttribute("aria-describedby", "cats-error");
    }
  });

  it("leaves the attributes off when none are given", () => {
    render(<CategoryPicker categories={[]} value={[]} onChange={vi.fn()} />);
    for (const trigger of screen.getAllByRole("button", { name: /select categories/i })) {
      expect(trigger).not.toHaveAttribute("aria-invalid");
      expect(trigger).not.toHaveAttribute("aria-describedby");
      expect(trigger).not.toHaveAttribute("id");
    }
  });
});

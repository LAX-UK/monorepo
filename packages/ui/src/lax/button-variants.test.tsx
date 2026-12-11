import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button-variants.js";
import { Button } from "./button.js";

describe("secondary button", () => {
  const classes = buttonVariants({ variant: "secondary" }).split(" ");

  it("has the field edge, no fill and no shadow", () => {
    expect(classes).toContain("border-lax-control-edge");
    expect(classes.some((name) => /^bg-(?!none)/.test(name))).toBe(false);
    expect(classes).toContain("font-semibold!");
    expect(classes.some((name) => name.includes("shadow"))).toBe(false);
    expect(classes).not.toContain("bg-lax-surface");
  });

  it("is disabled with the token pair, never with opacity", () => {
    expect(classes).toContain("disabled:border-lax-line");
    expect(classes).toContain("disabled:text-lax-disabled-fg");
    expect(classes.some((name) => name.includes("opacity"))).toBe(false);
  });
});

describe("danger-secondary button", () => {
  const classes = buttonVariants({ variant: "danger-secondary" }).split(" ");

  it("is outlined in the danger tone, with no fill and no shadow", () => {
    expect(classes).toContain("border-lax-danger");
    expect(classes).toContain("text-lax-danger");
    expect(classes.some((name) => /^bg-(?!none)/.test(name))).toBe(false);
    expect(classes).toContain("font-semibold!");
    expect(classes.some((name) => name.includes("shadow"))).toBe(false);
  });

  it("is disabled with the same token pair as secondary, never with opacity", () => {
    expect(classes).toContain("disabled:border-lax-line");
    expect(classes).toContain("disabled:text-lax-disabled-fg");
    expect(classes.some((name) => name.includes("opacity"))).toBe(false);
  });
});

describe("link button", () => {
  it("is an underlined 14px text action with no box", () => {
    render(<Button variant="link">How bidding works</Button>);
    const button = screen.getByRole("button", { name: "How bidding works" });
    expect(button).toHaveClass("underline", "underline-offset-4", "text-lax-14");
    expect(button).toHaveClass("h-auto!", "px-0!");
  });

  it("does not press and keeps the touch target of the kit", () => {
    render(<Button variant="link">Change</Button>);
    const button = screen.getByRole("button", { name: "Change" });
    expect(button).toHaveClass("active:animate-none!");
    expect(button).toHaveClass("lax-target");
  });

  it("ignores the size, so it stays flush with the text around it", () => {
    for (const size of ["sm", "md", "lg"] as const) {
      const classes = buttonVariants({ variant: "link", size }).split(" ");
      expect(classes).toContain("h-auto!");
      expect(classes).toContain("px-0!");
    }
  });

  it("is greyed without underline when disabled, with no fade", () => {
    render(
      <Button variant="link" disabled>
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveClass("disabled:text-lax-disabled-fg", "disabled:no-underline");
    expect(button.className).not.toContain("opacity");
  });
});

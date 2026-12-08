import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LaxAvatar, laxAvatarInitials } from "./lax-avatar.js";

describe("laxAvatarInitials", () => {
  it("takes the first and last word of the name", () => {
    expect(laxAvatarInitials("Ana Maria Silva", "a@example.com")).toBe("AS");
    expect(laxAvatarInitials("ana", "a@example.com")).toBe("A");
  });

  it("falls back to the email, then a question mark", () => {
    expect(laxAvatarInitials("  ", "sam@example.com")).toBe("S");
    expect(laxAvatarInitials("", "")).toBe("?");
  });
});

describe("LaxAvatar", () => {
  const person = { displayName: "Ana Silva", email: "ana@example.com" };

  it("draws the initials in Outfit 12/16 medium on the neutral chip, hidden from assistive tech", () => {
    const { container } = render(<LaxAvatar person={person} />);
    const avatar = container.querySelector("[data-slot=lax-avatar]");
    expect(avatar).toHaveTextContent("AS");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    for (const token of [
      "font-label",
      "text-xs",
      "leading-4",
      "font-medium",
      "size-8",
      "ring-1",
      "ring-inset",
    ]) {
      expect(avatar?.className).toContain(token);
    }
    expect(avatar?.className).toContain("bg-lax-neutral-bg");
    expect(avatar?.className).toContain("ring-border-hairline");
  });

  it("uses the same type at the bottom bar's size and on a dark header", () => {
    const { container } = render(<LaxAvatar person={person} size="sm" tone="on-dark" />);
    const avatar = container.querySelector("[data-slot=lax-avatar]");
    expect(avatar?.className).toContain("size-6");
    expect(avatar?.className).toContain("text-xs");
    expect(avatar?.className).not.toContain("text-[10px]");
    expect(avatar?.className).toContain("bg-hero-foreground/15");
  });

  it("shows the photo when there is one", () => {
    const { container } = render(
      <LaxAvatar person={{ ...person, avatarUrl: "/ana.jpg" }} size="sm" />,
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "/ana.jpg");
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("falls back to the initials when the photo cannot load", () => {
    const { container } = render(<LaxAvatar person={{ ...person, avatarUrl: "/gone.jpg" }} />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-slot=lax-avatar]")).toHaveTextContent("AS");
  });

  it("falls back to the initials when the photo failed before hydration", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    try {
      const { container } = render(<LaxAvatar person={{ ...person, avatarUrl: "/gone.jpg" }} />);
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("[data-slot=lax-avatar]")).toHaveTextContent("AS");
    } finally {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "complete", original);
    }
  });
});

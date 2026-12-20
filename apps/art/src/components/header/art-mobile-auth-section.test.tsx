// @vitest-environment jsdom
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuestAuthSection } from "./art-mobile-auth-section";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderSection(onNavigate?: () => void) {
  act(() => {
    root.render(
      <GuestAuthSection
        registerHref="/register?returnTo=%2F"
        loginHref="/login?returnTo=%2F"
        {...(onNavigate ? { onNavigate } : {})}
      />,
    );
  });
  const links = [...container.querySelectorAll("a")];
  const create = links.find((a) => a.textContent === "Create account");
  if (!create) throw new Error("Create account link not rendered");
  return { create, signIn: links.find((a) => a.textContent === "Sign in") };
}

describe("GuestAuthSection", () => {
  it("draws 'Create account' as a plain anchor to the register address, in the button classes", () => {
    const { create } = renderSection();
    expect(create.tagName).toBe("A");
    expect(create.getAttribute("href")).toBe("/register?returnTo=%2F");
    expect(create.getAttribute("aria-disabled")).toBe("false");
    for (const cls of buttonVariants({ variant: "primary", size: "lg" }).split(" ")) {
      expect(create.className).toContain(cls);
    }
    expect(create.className).toContain("w-full");
    expect(create.className).not.toContain("pointer-events-none opacity-60");
  });

  it("shows 'Opening…' and disables both links while the redirect is under way", () => {
    const onNavigate = vi.fn();
    const { create, signIn } = renderSection(onNavigate);
    // Stop jsdom navigating when the anchor is clicked.
    create.addEventListener("click", (event) => event.preventDefault());
    act(() => {
      create.click();
    });
    expect(create.textContent).toBe("Opening…");
    expect(create.getAttribute("aria-disabled")).toBe("true");
    expect(create.className).toContain("pointer-events-none");
    expect(create.className).toContain("opacity-60");
    expect(signIn?.getAttribute("aria-disabled")).toBe("true");
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true");
    // The drawer stays open for a full-page auth redirect.
    expect(onNavigate).not.toHaveBeenCalled();
  });
});

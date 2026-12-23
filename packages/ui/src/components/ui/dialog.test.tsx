import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./dialog.js";

const open = (className?: string) =>
  render(
    <Dialog open>
      <DialogContent className={className}>
        <DialogTitle>Rename</DialogTitle>
        <DialogDescription>Choose a new name.</DialogDescription>
      </DialogContent>
    </Dialog>,
  );

describe("DialogContent on a phone", () => {
  it("keeps a 16px gutter either side and rounded corners at every width", () => {
    open();
    const { className } = screen.getByRole("dialog");
    expect(className).toContain("w-[calc(100%-2rem)]");
    expect(className).toContain("max-w-lg");
    expect(className).toContain("rounded-lg");
    expect(className).not.toContain("sm:rounded-lg");
  });

  it("lets a caller still set its own width and radius", () => {
    open("w-auto rounded-none");
    const { className } = screen.getByRole("dialog");
    expect(className).toContain("w-auto");
    expect(className).toContain("rounded-none");
    expect(className).not.toContain("w-[calc(100%-2rem)]");
  });
});

describe("DialogContent close button (CSW-70)", () => {
  it("is a 44px target, named Close, centred where the 16px icon sat", () => {
    open();
    const close = screen.getByRole("button", { name: "Close" });
    expect(close.className).toContain("size-11");
    expect(close.className).toContain("top-0.5");
    expect(close.className).toContain("right-0.5");
    expect(close.className).toMatch(/(^|\s)flex(\s|$)/);
    expect(close.querySelector("svg")?.getAttribute("class")).toContain("size-4");
  });

  it("draws its ring for keyboard focus only, not when a dialog opens under a pointer", () => {
    open();
    const classes = screen.getByRole("button", { name: "Close" }).className.split(/\s+/);
    expect(classes.filter((c) => c.startsWith("focus:"))).toEqual([]);
    expect(classes).toContain("focus-visible:ring-2");
    expect(classes).toContain("focus-visible:ring-ring");
  });
});

describe("DialogHeader keeps clear of the close (CSW-70)", () => {
  it("insets both sides on a phone, where the title is centred, and the right side from sm", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader data-testid="header">
            <DialogTitle>Remove this passkey from your LAX Account?</DialogTitle>
            <DialogDescription>You can add it again later.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    const classes = screen.getByTestId("header").className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["px-7", "sm:pl-0", "text-center"]));
  });
});

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Scrim } from "./scrim.js";

afterEach(cleanup);

describe("Scrim", () => {
  it("hands its ref to the overlay element, so the dialog portal can wait for its fade-out", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(
      <DialogPrimitive.Root open>
        <DialogPrimitive.Portal>
          <Scrim ref={ref} className="max-md:hidden" />
          <DialogPrimitive.Content aria-describedby={undefined}>
            <DialogPrimitive.Title>Title</DialogPrimitive.Title>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>,
    );
    const overlay = document.querySelector('[data-lax-motion="scrim"]');
    expect(overlay).not.toBeNull();
    expect(ref.current).toBe(overlay);
    expect(overlay?.className).toContain("bg-lax-scrim");
    expect(overlay?.className).toContain("max-md:hidden");
  });
});

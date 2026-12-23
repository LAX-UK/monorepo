// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";
import { Toaster } from "./toaster.js";

afterEach(() => {
  act(() => toast.dismiss());
  cleanup();
});

async function raise(): Promise<HTMLElement> {
  await act(async () => {
    toast("Saved");
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const list = document.querySelector<HTMLElement>("[data-sonner-toaster]");
  if (!list) throw new Error("expected the toaster list");
  return list;
}

describe("lax Toaster", () => {
  it("sits 24px from the edges on desktop by default", async () => {
    render(<Toaster />);
    const list = await raise();
    expect(list.style.getPropertyValue("--offset-bottom")).toBe("24px");
    expect(list.style.getPropertyValue("--offset-right")).toBe("24px");
  });

  it("takes a host's desktop offset, keeping 24px on the sides it leaves out", async () => {
    render(<Toaster offset={{ bottom: "calc(var(--dock, 0px) + 24px)" }} />);
    const list = await raise();
    expect(list.style.getPropertyValue("--offset-bottom")).toBe("calc(var(--dock, 0px) + 24px)");
    expect(list.style.getPropertyValue("--offset-right")).toBe("24px");
  });

  it("draws the loading spinner in the LAX muted ink, so it shows on the dark surface", async () => {
    render(<Toaster />);
    await act(async () => {
      toast.loading("Saving");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const loader = document.querySelector(".sonner-loading-wrapper");
    expect(loader?.className).toContain("[&_.sonner-loading-bar]:bg-lax-muted!");
  });
});

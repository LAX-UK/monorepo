import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible.js";
import { Disclosure, DisclosureGroup, DisclosureItem } from "./index.js";

/** The browser fires `beforematch` at a closed until-found panel that holds a find-in-page match. */
const fromHere = (file: string) => resolve(dirname(fileURLToPath(import.meta.url)), file);

const found = (panel: Element | null) =>
  act(() => {
    panel?.dispatchEvent(new Event("beforematch", { bubbles: true }));
  });

/** The selector of the rule in until-found.css, read from the stylesheet itself. */
const SHOWN_BEFORE_HYDRATION = /^([^{]+)\{/
  .exec(readFileSync(fromHere("until-found.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""))?.[1]
  ?.trim() as string;

const accordion = (props: Record<string, unknown> = {}) => (
  <Accordion type="single" collapsible {...props}>
    <AccordionItem value="a">
      <AccordionTrigger>First</AccordionTrigger>
      <AccordionContent>Answer A</AccordionContent>
    </AccordionItem>
    <AccordionItem value="b">
      <AccordionTrigger>Second</AccordionTrigger>
      <AccordionContent>Answer B</AccordionContent>
    </AccordionItem>
  </Accordion>
);

const group = (props: Record<string, unknown> = {}) => (
  <DisclosureGroup {...props}>
    <DisclosureItem value="a" title="First">
      Answer A
    </DisclosureItem>
    <DisclosureItem value="b" title="Second">
      Answer B
    </DisclosureItem>
  </DisclosureGroup>
);

const single = (props: Record<string, unknown> = {}) => (
  <>
    <Disclosure title="Terms" {...props}>
      Answer T
    </Disclosure>
  </>
);

const collapsible = (props: Record<string, unknown> = {}) => (
  <Collapsible {...props}>
    <CollapsibleTrigger>Terms</CollapsibleTrigger>
    <CollapsibleContent>Answer C</CollapsibleContent>
  </Collapsible>
);

const KINDS = [
  ["Accordion", () => accordion({ defaultValue: "b" }), "Answer A", "First"],
  ["DisclosureGroup", () => group({ defaultValue: "b" }), "Answer A", "First"],
  ["Disclosure", () => single(), "Answer T", "Terms"],
  ["Collapsible", () => collapsible(), "Answer C", "Terms"],
] as const;

describe.each(KINDS)("%s closed answers", (_name, make, answer, trigger) => {
  it("are in the server HTML inside a hidden=until-found panel", () => {
    const html = renderToString(make());
    expect(html).toContain(answer);
    const host = document.createElement("div");
    host.innerHTML = html;
    const panel = host.querySelector('[data-slot$="-content"][data-state="closed"]');
    expect(panel?.getAttribute("hidden")).toBe("until-found");
    expect(panel?.textContent).toContain(answer);
  });

  it("stay hidden in the live page and open as an ordinary panel with their trigger", async () => {
    render(make());
    const button = screen.getByRole("button", { name: trigger });
    const panel = screen.getByText(answer).closest("[data-state]");
    expect(panel).toHaveAttribute("hidden", "until-found");
    expect(screen.getByText(answer)).not.toBeVisible();
    fireEvent.click(button);
    await waitFor(() => expect(panel).not.toHaveAttribute("hidden"));
    expect(screen.getByText(answer)).toBeVisible();
    fireEvent.click(button);
    await waitFor(() => expect(panel).toHaveAttribute("hidden", "until-found"));
  });

  it("open when the browser finds a match in them", async () => {
    render(make());
    const button = screen.getByRole("button", { name: trigger });
    const panel = screen.getByText(answer).closest("[data-state]");
    expect(button).toHaveAttribute("aria-expanded", "false");
    found(panel);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(panel).toHaveAttribute("data-state", "open");
    await waitFor(() => expect(panel).not.toHaveAttribute("hidden"));
  });
});

describe("open panels", () => {
  it("carry no hidden attribute once the page is live", () => {
    render(accordion({ defaultValue: "a" }));
    const panel = screen.getByText("Answer A").closest("[data-state]");
    expect(panel).toHaveAttribute("data-state", "open");
    expect(panel).not.toHaveAttribute("hidden");
  });

  it("are written with the attribute in the server HTML, which until-found.css shows", () => {
    const html = renderToString(accordion({ defaultValue: "a" }));
    const host = document.createElement("div");
    host.innerHTML = html;
    const panel = host.querySelector('[data-state="open"][data-slot="accordion-content"]');
    expect(panel?.getAttribute("hidden")).toBe("until-found");
    expect(panel?.matches(SHOWN_BEFORE_HYDRATION)).toBe(true);
  });

  it("drop their style once when they close so the next open fades in again", async () => {
    render(single({ defaultOpen: true }));
    const panel = screen.getByText("Answer T").closest<HTMLElement>("[data-state]");
    const display = vi.fn();
    const style = panel?.style;
    if (!panel || !style) throw new Error("panel missing");
    Object.defineProperty(panel, "style", {
      value: new Proxy(style, {
        set(target, key, value) {
          if (key === "display") display(value);
          return Reflect.set(target, key, value);
        },
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Terms" }));
    await waitFor(() => expect(panel).toHaveAttribute("hidden", "until-found"));
    expect(display.mock.calls).toEqual([["none"], [""]]);
  });
});

describe("controlled panels", () => {
  it("Accordion reports a find through onValueChange and stays closed until the parent says", async () => {
    const onValueChange = vi.fn();
    render(accordion({ value: "", onValueChange }));
    found(screen.getByText("Answer B").closest("[data-state]"));
    expect(onValueChange).toHaveBeenCalledWith("b");
    expect(screen.getByRole("button", { name: "Second" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("DisclosureGroup (multiple) reports the opened item", async () => {
    const onValueChange = vi.fn();
    render(group({ type: "multiple", value: ["a"], onValueChange }));
    found(screen.getByText("Answer B").closest("[data-state]"));
    expect(onValueChange).toHaveBeenCalledWith(["a", "b"]);
  });

  it("Disclosure and Collapsible report a find through onOpenChange", async () => {
    const onOpenChange = vi.fn();
    const { unmount } = render(single({ open: false, onOpenChange }));
    found(screen.getByText("Answer T").closest("[data-state]"));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    unmount();
    const onChange = vi.fn();
    render(collapsible({ open: false, onOpenChange: onChange }));
    found(screen.getByText("Answer C").closest("[data-state]"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("an unrelated element with a match changes nothing", async () => {
    const onValueChange = vi.fn();
    render(accordion({ defaultValue: "a", onValueChange }));
    found(document.body);
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("forceMount", () => {
  it("a panel that mounts itself keeps its own hidden", () => {
    render(
      <Collapsible>
        <CollapsibleTrigger>Filters</CollapsibleTrigger>
        <CollapsibleContent forceMount>Options</CollapsibleContent>
      </Collapsible>,
    );
    expect(screen.getByText("Options")).not.toHaveAttribute("hidden", "until-found");
  });
});

describe("live behaviour", () => {
  it("opens exactly once per match under StrictMode", async () => {
    const onValueChange = vi.fn();
    render(<StrictMode>{accordion({ onValueChange })}</StrictMode>);
    found(screen.getByText("Answer A").closest("[data-slot=accordion-content]"));
    await waitFor(() => expect(onValueChange).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("keeps a caller ref and still works", async () => {
    const ref = vi.fn();
    const onValueChange = vi.fn();
    render(
      accordion({ onValueChange, children: undefined }) && (
        <Accordion type="single" collapsible onValueChange={onValueChange}>
          <AccordionItem value="a">
            <AccordionTrigger>First</AccordionTrigger>
            <AccordionContent ref={ref}>Answer A</AccordionContent>
          </AccordionItem>
        </Accordion>
      ),
    );
    expect(ref).toHaveBeenCalledWith(expect.any(HTMLElement));
    found(screen.getByText("Answer A").closest("[data-slot=accordion-content]"));
    await waitFor(() => expect(onValueChange).toHaveBeenCalledTimes(1));
  });
});

describe("the helper block", () => {
  const BLOCK = /\/\/ until-found:start[\s\S]*?\/\/ until-found:end/;
  const read = (file: string) => {
    const text = readFileSync(fromHere(file), "utf8");
    const block = BLOCK.exec(text)?.[0];
    if (!block) throw new Error(`${file} has no until-found block`);
    return block;
  };

  it("is the same in the kit Accordion, Collapsible and Disclosure", () => {
    const accordion = read("../components/ui/accordion.tsx");
    expect(read("../components/ui/collapsible.tsx")).toBe(accordion);
    expect(read("disclosure.tsx")).toBe(accordion);
  });
});

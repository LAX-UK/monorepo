import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./accordion.js";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible.js";

function faq(defaultValue: string[] = []) {
  return (
    <Accordion type="multiple" defaultValue={defaultValue}>
      <AccordionItem value="a">
        <AccordionTrigger>Question A</AccordionTrigger>
        <AccordionContent>Answer A</AccordionContent>
      </AccordionItem>
      <AccordionItem value="b">
        <AccordionTrigger>Question B</AccordionTrigger>
        <AccordionContent>Answer B</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

const panel = (text: string) =>
  screen.getByText(text).closest("[data-slot=accordion-content]") as HTMLElement;

const click = async (text: string) => {
  await act(async () => {
    fireEvent.click(screen.getByText(text));
  });
};

describe("kit Accordion: closed answers stay in the HTML", () => {
  it("renders every answer; closed ones hidden until found, open ones plain", () => {
    render(faq(["b"]));
    expect(panel("Answer A")).toHaveAttribute("hidden", "until-found");
    expect(panel("Answer A")).toHaveAttribute("data-state", "closed");
    expect(panel("Answer B")).toHaveAttribute("data-state", "open");
    expect(panel("Answer B")).not.toHaveAttribute("hidden");
    expect(panel("Answer A")).toHaveAttribute("data-lax-motion", "disclosure");
  });

  it("carries no dead animation classes and no transition", () => {
    render(faq());
    expect(panel("Answer A").className).not.toMatch(/animate-accordion|transition|duration-/);
  });

  it("marks only the panel that was opened for the fade, and a panel open from the start stays unmarked", async () => {
    render(faq(["b"]));
    expect(panel("Answer B")).not.toHaveAttribute("data-entered");
    await click("Question A");
    expect(panel("Answer A")).toHaveAttribute("data-state", "open");
    expect(panel("Answer A")).toHaveAttribute("data-entered");
    expect(panel("Answer A")).not.toHaveAttribute("hidden");
    // A sibling that was open all along does not replay.
    expect(panel("Answer B")).not.toHaveAttribute("data-entered");
    await click("Question A");
    expect(panel("Answer A")).toHaveAttribute("data-state", "closed");
    expect(panel("Answer A")).toHaveAttribute("hidden", "until-found");
    expect(panel("Answer A")).not.toHaveAttribute("data-entered");
  });

  it("opens the item when the browser reveals a closed answer (beforematch)", async () => {
    render(faq());
    await act(async () => {
      panel("Answer A").dispatchEvent(new Event("beforematch"));
    });
    expect(panel("Answer A")).toHaveAttribute("data-state", "open");
    expect(screen.getByText("Question A").closest("button")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // The browser removes the keyword when it reveals; closing puts it back.
    await click("Question A");
    expect(panel("Answer A")).toHaveAttribute("hidden", "until-found");
  });

  it("keeps controlled use working", () => {
    const calls: string[] = [];
    render(
      <Accordion type="single" collapsible value="" onValueChange={(v) => calls.push(v)}>
        <AccordionItem value="a">
          <AccordionTrigger>Q</AccordionTrigger>
          <AccordionContent>A</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    fireEvent.click(screen.getByText("Q"));
    expect(calls).toEqual(["a"]);
  });

  it("leaves a panel that sets forceMount and hidden itself alone", async () => {
    render(
      <Accordion type="single" collapsible>
        <AccordionItem value="a">
          <AccordionTrigger>Q</AccordionTrigger>
          <AccordionContent forceMount hidden>
            Own
          </AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    const own = panel("Own");
    expect(own).toHaveAttribute("hidden", "");
    expect(own).not.toHaveAttribute("data-lax-motion");
  });
});

describe("kit Collapsible: closed content stays in the HTML", () => {
  it("renders closed content hidden until found and marks it for the fade when it opens", async () => {
    render(
      <Collapsible>
        <CollapsibleTrigger>More</CollapsibleTrigger>
        <CollapsibleContent>Hidden words</CollapsibleContent>
      </Collapsible>,
    );
    const content = screen.getByText("Hidden words");
    expect(content).toHaveAttribute("hidden", "until-found");
    expect(content).toHaveAttribute("data-lax-motion", "disclosure");
    await click("More");
    expect(content).toHaveAttribute("data-state", "open");
    expect(content).toHaveAttribute("data-entered");
    expect(content).not.toHaveAttribute("hidden");
  });
});

describe("server and client HTML", () => {
  it("writes closed panels as hidden=until-found and hydrates without a recoverable error", async () => {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    const html = renderToString(faq(["b"]));
    // Server HTML: every panel carries the keyword, the closed answer is in the page.
    expect(html).toMatch(/hidden="until-found"[^>]*>(?:<div[^>]*>)?Answer A/i);
    expect(html).toContain("Answer B");
    const errors: unknown[] = [];
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);
    await act(async () => {
      hydrateRoot(host, faq(["b"]), { onRecoverableError: (e) => errors.push(e) });
    });
    expect(errors).toEqual([]);
    expect(host.querySelector("[data-slot=accordion-content][data-state=closed]")).toHaveAttribute(
      "hidden",
      "until-found",
    );
    host.remove();
  });
});

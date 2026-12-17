import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { Disclosure, DisclosureGroup, DisclosureItem } from "./index.js";

const toggle = (d: HTMLDetailsElement, open: boolean) => {
  d.open = open;
  d.dispatchEvent(new Event("toggle"));
};

describe("Disclosure", () => {
  it("is native details, closed by default, with the body in the page", () => {
    const { container } = render(<Disclosure title="Terms">Body</Disclosure>);
    const details = container.querySelector("details") as HTMLDetailsElement;
    expect(details.children[0]?.tagName).toBe("SUMMARY");
    expect(details.children[0]).toHaveTextContent("Terms");
    expect(details).not.toHaveAttribute("open");
    // Closed but present: find-in-page can match it and open the panel.
    expect(screen.getByText("Body")).toBeInTheDocument();
    expect(container.querySelector("[hidden]")).toBeNull();
  });

  it("opens from defaultOpen and carries the disclosure slots", () => {
    const { container } = render(
      <Disclosure title="Terms" defaultOpen>
        <p>Body</p>
      </Disclosure>,
    );
    const details = container.querySelector('details[data-slot="disclosure"]');
    expect(details).toHaveAttribute("open");
    expect(details?.children[0]).toHaveAttribute("data-slot", "disclosure-summary");
    // One wrapper after the summary, which `::details-content` fades as a whole.
    expect(details?.children).toHaveLength(2);
  });

  it("follows the open prop and reports toggles", () => {
    const onOpenChange = vi.fn();
    const { container, rerender } = render(
      <Disclosure title="Terms" open={false} onOpenChange={onOpenChange}>
        Body
      </Disclosure>,
    );
    const details = container.querySelector("details") as HTMLDetailsElement;
    toggle(details, true);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    rerender(
      <Disclosure title="Terms" open onOpenChange={onOpenChange}>
        Body
      </Disclosure>,
    );
    expect(details).toHaveAttribute("open");
  });

  it("draws the frame only when framed", () => {
    const { container } = render(
      <>
        <Disclosure title="A">a</Disclosure>
        <Disclosure title="B" framed>
          b
        </Disclosure>
      </>,
    );
    const [plain, framed] = Array.from(container.querySelectorAll("details"));
    expect(plain?.className).not.toContain("border-lax-line");
    expect(framed?.className).toContain("border-lax-line");
  });

  it("renders disabled as a static greyed row that cannot be toggled", () => {
    const { container } = render(
      <Disclosure title="Terms" disabled>
        Body
      </Disclosure>,
    );
    expect(container.querySelector("details")).toBeNull();
    expect(container.querySelector("summary")).toBeNull();
    expect(container.querySelector('[data-slot="disclosure-disabled"]')).toHaveTextContent("Terms");
    expect(container.querySelector("[aria-disabled]")).toBeNull();
    expect(screen.queryByText("Body")).toBeNull();
  });

  it("ships as a server component: no client directive and no state hooks", async () => {
    const { readFile } = await import("node:fs/promises");
    const source = await readFile(`${process.cwd()}/src/lax/disclosure.tsx`, "utf8");
    expect(source).not.toMatch(/["']use client["']/);
    expect(source).not.toMatch(/\buse(State|Effect|Ref|LayoutEffect)\b/);
    expect(source).not.toMatch(/radix-ui/);
    expect(source).not.toMatch(/until-found/);
  });

  it("has no axe violations open or closed", async () => {
    const { container } = render(
      <>
        <Disclosure title="One">A</Disclosure>
        <Disclosure title="Two" defaultOpen framed>
          B
        </Disclosure>
        <Disclosure title="Three" disabled>
          C
        </Disclosure>
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("DisclosureGroup", () => {
  const group = (props = {}) => (
    <DisclosureGroup {...props}>
      <DisclosureItem value="a" title="First">
        A
      </DisclosureItem>
      <DisclosureItem value="b" title="Second" headingAs="h4">
        B
      </DisclosureItem>
    </DisclosureGroup>
  );

  it("gives single items one shared name so one opens at a time", () => {
    const { container } = render(group());
    const names = Array.from(container.querySelectorAll("details")).map((d) =>
      d.getAttribute("name"),
    );
    expect(names[0]).toBeTruthy();
    expect(new Set(names).size).toBe(1);
  });

  it("gives multiple items no name", () => {
    const { container } = render(group({ type: "multiple" }));
    expect(container.querySelector("details[name]")).toBeNull();
  });

  it("opens the defaultValue item", () => {
    const { container } = render(group({ defaultValue: "b" }));
    const [a, b] = Array.from(container.querySelectorAll("details"));
    expect(a).not.toHaveAttribute("open");
    expect(b).toHaveAttribute("open");
    const many = render(group({ type: "multiple", defaultValue: ["a", "b"] }));
    expect(many.container.querySelectorAll("details[open]")).toHaveLength(2);
  });

  it("needs items as direct children: a wrapped item gets no shared name or defaultOpen", () => {
    const { container } = render(
      <DisclosureGroup defaultValue="b">
        <DisclosureItem value="a" title="First">
          A
        </DisclosureItem>
        <div>
          <DisclosureItem value="b" title="Second">
            B
          </DisclosureItem>
        </div>
        <>
          <DisclosureItem value="c" title="Third">
            C
          </DisclosureItem>
          <DisclosureItem value="d" title="Fourth">
            D
          </DisclosureItem>
        </>
      </DisclosureGroup>,
    );
    const [a, b, c, d] = Array.from(container.querySelectorAll("details"));
    expect(a).toHaveAttribute("name");
    expect(b).not.toHaveAttribute("name");
    expect(b).not.toHaveAttribute("open");
    expect(c).not.toHaveAttribute("name");
    expect(d).not.toHaveAttribute("name");
  });

  it("has no heading unless asked, and then inside the summary", () => {
    const { container } = render(group());
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 4, name: "Second" })).toBeInTheDocument();
    expect(container.querySelector("summary > h4")).not.toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(group({ defaultValue: "a" }));
    expect(await axeViolations(container)).toEqual([]);
  });
});

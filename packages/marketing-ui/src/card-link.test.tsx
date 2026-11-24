import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD_LINK_CARD, CardLink, CardLinkCue, CardLinkRaised } from "./card-link.js";

afterEach(cleanup);

describe("CardLink", () => {
  it("is the card's one real link, its layer filling the card", () => {
    render(
      <article className={CARD_LINK_CARD}>
        <h3>
          <CardLink href="/sales/winter">Winter Evening Sale</CardLink>
        </h3>
      </article>,
    );
    const link = screen.getByRole("link", { name: "Winter Evening Sale" });
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(link.getAttribute("href")).toBe("/sales/winter");
    expect(link).toHaveClass("after:absolute", "after:inset-0", "lax-card-title");
    expect(link).not.toHaveClass("relative", "absolute");
  });

  it("passes the usual link props through, such as a prefetch choice and a class", () => {
    render(
      <CardLink href="/a" prefetch={false} className="extra" data-testid="t">
        A
      </CardLink>,
    );
    expect(screen.getByTestId("t")).toHaveClass("extra");
  });
});

describe("CARD_LINK_CARD", () => {
  it("positions the card and rings all of it while the link has keyboard focus", () => {
    const classes = CARD_LINK_CARD.split(" ");
    expect(classes).toContain("relative");
    expect(classes).toContain("has-[[data-card-link]:focus-visible]:outline");
    expect(classes).toContain("has-[[data-card-link]:focus-visible]:outline-2");
    expect(classes).toContain("has-[[data-card-link]:focus-visible]:outline-ring");
  });

  it("has no hover of its own: hover comes from the kit's card tokens", () => {
    expect(CARD_LINK_CARD).not.toMatch(/hover:/);
  });
});

describe("CardLinkRaised", () => {
  it("lifts a control above the link layer with a 44px target, and the control still works", () => {
    const onClick = vi.fn();
    render(
      <CardLinkRaised>
        <button type="button" onClick={onClick}>
          Remind me
        </button>
      </CardLinkRaised>,
    );
    const button = screen.getByRole("button", { name: "Remind me" });
    const raised = button.parentElement;
    expect(raised).toHaveClass("relative", "z-10");
    expect(raised?.className).toContain("[&_:is(a,button)]:min-h-11");
    expect(raised?.className).toContain("[&_:is(a,button)]:min-w-11");
    expect(fireEvent.click(button)).toBe(true);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("CardLinkCue", () => {
  it("looks like an action but is no second link and is hidden from assistive technology", () => {
    render(
      <article className={CARD_LINK_CARD}>
        <CardLink href="/s">Sale</CardLink>
        <CardLinkCue className="btn">View sale</CardLinkCue>
      </article>,
    );
    const cue = screen.getByText("View sale");
    expect(cue).toHaveClass("btn");
    expect(cue.getAttribute("aria-hidden")).toBe("true");
    expect(cue.closest("a")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("View sale", { ignore: "[aria-hidden]" })).toBeNull();
  });

  it("takes no pointer events, whatever look it is given, so a positioned look cannot cover the link", () => {
    render(<CardLinkCue className="relative">View sale</CardLinkCue>);
    expect(screen.getByText("View sale")).toHaveClass("relative", "pointer-events-none");
  });
});

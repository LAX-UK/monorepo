import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PaddleLine } from "./paddle-line";

describe("PaddleLine", () => {
  it("sets the paddle number apart on a web-bidding sale", () => {
    render(
      <p>
        <PaddleLine deliveryMode="online" paddle={5} />
      </p>,
    );
    const number = screen.getByText("5");
    expect(number.tagName).toBe("STRONG");
    expect(number.parentElement?.textContent).toBe("Your paddle for this sale: 5");
  });

  it("uses the room wording for an in-room sale", () => {
    render(
      <p>
        <PaddleLine deliveryMode="onsite" paddle={47} />
      </p>,
    );
    expect(screen.getByText("47").parentElement?.textContent).toBe(
      "Your paddle: 47. Use it in the room, or for telephone and absentee bids.",
    );
  });
});

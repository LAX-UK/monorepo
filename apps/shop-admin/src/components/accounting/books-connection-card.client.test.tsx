// @vitest-environment jsdom
import { toBooksCardModel } from "@/server/domain/books-connection-card.vm";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BooksConnectionCard } from "./books-connection-card.client";

const base = {
  legalName: "London Art Exchange Ltd",
  connectedAt: "2026-12-02T10:00:00.000Z",
  lastRefreshedAt: "2026-12-10T09:00:00.000Z",
  problemCode: null,
};

describe("BooksConnectionCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T20:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the company, its state and when it was connected, with nothing to press", () => {
    render(<BooksConnectionCard model={toBooksCardModel({ ...base, state: "connected" })} />);
    expect(screen.getByText("London Art Exchange Ltd")).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(
      screen.getByText("Connected Wed 2 Dec · last renewed Thu 10 Dec, 09:00 GMT"),
    ).toBeTruthy();
    expect(screen.getByText("Managed in Bid admin › Finance › Zoho Books")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says where Bid admin manages the connection when it needs reconnecting", () => {
    render(
      <BooksConnectionCard
        model={toBooksCardModel({
          ...base,
          state: "needs_reconnecting",
          problemCode: "zoho_books_invalid_grant",
        })}
      />,
    );
    expect(screen.getByText("Needs reconnecting")).toBeTruthy();
    expect(
      screen.getByText(
        /Ask Bid admin finance staff to reconnect it in Bid admin › Finance › Zoho Books\./,
      ),
    ).toBeTruthy();
  });

  it("shows a notice when the connection could not be loaded", () => {
    render(<BooksConnectionCard model={toBooksCardModel(null)} />);
    expect(
      screen.getByText("The Books connection could not be loaded. Try again in a moment."),
    ).toBeTruthy();
  });
});

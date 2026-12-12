// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConnectionStatusChip } from "./connection-status-chip";

afterEach(cleanup);

describe("ConnectionStatusChip", () => {
  it.each([
    ["connected", "Connected"],
    ["reconnecting", "Reconnecting"],
    ["disconnected", "Connection lost"],
  ] as const)("says %s in words", (status, label) => {
    render(<ConnectionStatusChip status={status} />);
    expect(screen.getByRole("status")).toHaveTextContent(label);
  });

  it("says it is waiting for events when nothing has arrived yet while the feed is down", () => {
    render(<ConnectionStatusChip status="disconnected" />);
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for events");
  });

  it("can hide itself while connected, but never while the feed is down", () => {
    const { rerender, container } = render(
      <ConnectionStatusChip status="connected" hideWhenConnected />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<ConnectionStatusChip status="reconnecting" hideWhenConnected />);
    expect(screen.getByRole("status")).toHaveTextContent("Reconnecting");
  });
});

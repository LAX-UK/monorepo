import { COLLECT_COPY } from "@/lib/collect/collect-copy";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CollectTimePicker } from "./collect-time-picker";

function renderPicker(props: Partial<React.ComponentProps<typeof CollectTimePicker>> = {}) {
  const onRetry = vi.fn();
  render(
    <CollectTimePicker
      slots={[]}
      value={null}
      onValueChange={() => {}}
      loading={false}
      failed={false}
      onRetry={onRetry}
      hasDay
      visitMinutes={20}
      {...props}
    />,
  );
  return { onRetry };
}

describe("CollectTimePicker", () => {
  it("announces a failed read as an alert notice with a way to try again", () => {
    const { onRetry } = renderPicker({ failed: true });

    expect(screen.getByRole("alert")).toHaveTextContent(COLLECT_COPY.time.loadFailed);
    fireEvent.click(screen.getByRole("button", { name: COLLECT_COPY.time.retry }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("names the times being read for assistive technology while the buttons are skeletons", () => {
    renderPicker({ loading: true });

    expect(screen.getByRole("status")).toHaveTextContent(COLLECT_COPY.time.loading);
  });
});

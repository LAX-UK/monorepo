import { act, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorSummary, Field, TextInput } from "./index.js";
import { Notice, NoticeLive } from "./notice-live.js";
import { useRaisedRef } from "./raised.js";

const ERRORS = [{ fieldId: "email", message: "Enter your email address" }];

function Form({ initial }: { initial: boolean }) {
  const [failed, setFailed] = React.useState(initial);
  return (
    <>
      <ErrorSummary errors={failed ? ERRORS : []} />
      <Field label="Email" error={failed ? "Enter your email address" : undefined}>
        <TextInput />
      </Field>
      <button type="button" onClick={() => setFailed(true)}>
        Save
      </button>
    </>
  );
}

const marked = (container: HTMLElement) => container.querySelectorAll("[data-lax-raised]").length;

describe("data-lax-raised under StrictMode", () => {
  it("leaves a summary and a field error present at first render unmarked", () => {
    const { container } = render(
      <React.StrictMode>
        <Form initial />
      </React.StrictMode>,
    );
    expect(container.querySelector(".lax-error-summary")).not.toBeNull();
    expect(container.querySelector(".lax-field-error")).not.toBeNull();
    expect(marked(container)).toBe(0);
  });

  it("marks the summary and the field error that appear after a state change", () => {
    const { container } = render(
      <React.StrictMode>
        <Form initial={false} />
      </React.StrictMode>,
    );
    expect(marked(container)).toBe(0);
    act(() => screen.getByRole("button", { name: "Save" }).click());
    expect(container.querySelector(".lax-error-summary[data-lax-raised]")).not.toBeNull();
    expect(container.querySelector(".lax-field-error[data-lax-raised]")).not.toBeNull();
  });

  it("marks an element an owner opts in after a state change, and not one in its first render", () => {
    function Owner({ initial }: { initial: boolean }) {
      const ref = useRaisedRef<HTMLDivElement>();
      const [on, setOn] = React.useState(initial);
      return (
        <>
          <Notice alert tone="danger" title="Blocked" ref={on ? ref : undefined} />
          <button type="button" onClick={() => setOn(true)}>
            Go
          </button>
        </>
      );
    }
    const first = render(
      <React.StrictMode>
        <Owner initial />
      </React.StrictMode>,
    );
    expect(marked(first.container)).toBe(0);
    first.unmount();
    const later = render(
      <React.StrictMode>
        <Owner initial={false} />
      </React.StrictMode>,
    );
    act(() => screen.getByRole("button", { name: "Go" }).click());
    expect(later.container.querySelector("[role=alert][data-lax-raised]")).not.toBeNull();
  });
});

describe("data-lax-raised after server rendering", () => {
  it("leaves a summary rendered on the server and hydrated unmarked", async () => {
    const html = renderToString(<Form initial />);
    expect(html).toContain("lax-error-summary");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(
        container,
        <React.StrictMode>
          <Form initial />
        </React.StrictMode>,
      );
    });
    expect(container.querySelector(".lax-error-summary")).not.toBeNull();
    expect(marked(container)).toBe(0);
    act(() => root?.unmount());
    container.remove();
  });
});

describe("NoticeLive children that arrive on their own", () => {
  it("marks a child that appears by its own state change, and not the one present at mount", async () => {
    function Late() {
      const [shown, setShown] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setShown(true)}>
            Show
          </button>
          {shown ? <Notice inLiveRegion tone="danger" title="Late" /> : null}
        </>
      );
    }
    const { container } = render(
      <NoticeLive assertive>
        <Notice inLiveRegion title="Early" />
        <Late />
      </NoticeLive>,
    );
    expect(marked(container)).toBe(0);
    act(() => screen.getByRole("button", { name: "Show" }).click());
    await waitFor(() => expect(container.querySelectorAll("[data-lax-raised]")).toHaveLength(1));
    expect(container.querySelector("[data-lax-raised]")).toHaveTextContent("Late");
  });
});

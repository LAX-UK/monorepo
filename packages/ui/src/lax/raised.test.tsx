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
      <Field id="email" label="Email" error={failed ? "Enter your email address" : undefined}>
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

  it("fades a field error through the summary, and only one that joins after the first render", () => {
    function Two() {
      const [errors, setErrors] = React.useState<{ fieldId: string; message: string }[]>([
        ...ERRORS,
      ]);
      return (
        <>
          <ErrorSummary errors={errors} />
          <Field id="email" label="Email" error="Enter your email address">
            <TextInput />
          </Field>
          <Field id="name" label="Name" error={errors.length > 1 ? "Enter a name" : undefined}>
            <TextInput />
          </Field>
          <button
            type="button"
            onClick={() => setErrors([...ERRORS, { fieldId: "name", message: "Enter a name" }])}
          >
            Again
          </button>
        </>
      );
    }
    const { container } = render(
      <React.StrictMode>
        <Two />
      </React.StrictMode>,
    );
    expect(marked(container)).toBe(0);
    act(() => screen.getByRole("button", { name: "Again" }).click());
    const raised = container.querySelectorAll(".lax-field-error[data-lax-raised]");
    expect(raised).toHaveLength(1);
    expect(raised[0]).toHaveTextContent("Enter a name");
  });

  it("leaves a field error with no summary unmarked: Field carries no motion code", () => {
    function Bare() {
      const [failed, setFailed] = React.useState(false);
      return (
        <>
          <Field label="Email" error={failed ? "Enter your email address" : undefined}>
            <TextInput />
          </Field>
          <button type="button" onClick={() => setFailed(true)}>
            Save
          </button>
        </>
      );
    }
    const { container } = render(<Bare />);
    act(() => screen.getByRole("button", { name: "Save" }).click());
    expect(container.querySelector(".lax-field-error")).not.toBeNull();
    expect(marked(container)).toBe(0);
  });

  it("marks a notice that mounts after its owner opted in, and not one in its first render", () => {
    function Owner({ initial }: { initial: boolean }) {
      const ref = useRaisedRef<HTMLDivElement>();
      const [on, setOn] = React.useState(initial);
      return (
        <>
          {on ? <Notice alert tone="danger" title="Blocked" ref={ref} /> : null}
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
    expect(first.container.querySelector("[role=alert]")).not.toBeNull();
    expect(marked(first.container)).toBe(0);
    first.unmount();
    const later = render(
      <React.StrictMode>
        <Owner initial={false} />
      </React.StrictMode>,
    );
    expect(later.container.querySelector("[role=alert]")).toBeNull();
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

describe("a notice in a NoticeLive region", () => {
  it("is marked when it arrives by its own state change, not when it is there at mount", async () => {
    function Region({ early }: { early: boolean }) {
      const [shown, setShown] = React.useState(early);
      const raise = useRaisedRef<HTMLDivElement>();
      return (
        <>
          <button type="button" onClick={() => setShown(true)}>
            Show
          </button>
          <NoticeLive assertive>
            {shown ? <Notice inLiveRegion ref={raise} tone="danger" title="Late" /> : null}
          </NoticeLive>
        </>
      );
    }
    const first = render(<Region early />);
    expect(marked(first.container)).toBe(0);
    first.unmount();
    const { container } = render(<Region early={false} />);
    expect(marked(container)).toBe(0);
    act(() => screen.getByRole("button", { name: "Show" }).click());
    await waitFor(() => expect(container.querySelectorAll("[data-lax-raised]")).toHaveLength(1));
    expect(container.querySelector("[data-lax-raised]")).toHaveTextContent("Late");
    expect(container.querySelector("[data-lax-live][data-lax-raised]")).toBeNull();
  });
});

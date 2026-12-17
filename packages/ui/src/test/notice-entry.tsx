import * as React from "react";
import { createRoot } from "react-dom/client";
import { ErrorSummary } from "../lax/error-summary.js";
import { Field } from "../lax/field.js";
import { TextInput } from "../lax/input.js";
import { Notice, NoticeLive } from "../lax/notice-live.js";
import { useRaisedRef } from "../lax/raised.js";

/**
 * Browser entry for the resolved notice tests: the real kit error summary, field error, alert
 * notice and live region, mounted with real React. `present` renders the errors in the first
 * render (as server HTML would paint them); otherwise the Save button raises them. `autoFocus`
 * is a page whose first control takes focus at load and whose summary has no submit counter.
 * A bare alert notice, and a notice in a live region, carry the marker themselves when the click
 * raises them (a consumer's `useRaisedRef`).
 */
function Probe({ present, autoFocus }: { present: boolean; autoFocus: boolean }) {
  const [submits, setSubmits] = React.useState(present ? 1 : 0);
  const raised = submits > 0;
  const raise = useRaisedRef<HTMLDivElement>();
  return (
    <div>
      <ErrorSummary
        errors={raised ? [{ fieldId: "name", message: "Enter a name" }] : []}
        {...(autoFocus ? {} : { focusKey: present ? 0 : submits })}
      />
      <Field id="name" label="Name" error={raised ? "Enter a name" : undefined}>
        <TextInput id="name" autoFocus={autoFocus} />
      </Field>
      {raised ? (
        <Notice
          alert
          tone="danger"
          title="Not saved"
          data-probe="alert"
          {...(present ? {} : { "data-lax-raised": "" })}
        >
          Try again.
        </Notice>
      ) : null}
      <NoticeLive assertive>
        {raised ? (
          <Notice inLiveRegion ref={raise} tone="danger" title="Saved elsewhere" data-probe="live">
            Reload.
          </Notice>
        ) : null}
      </NoticeLive>
      <Notice tone="info" title="For your information" data-probe="info">
        In the page from the start.
      </Notice>
      <p id="below">Below the form</p>
      <button id="save" type="button" onClick={() => setSubmits((n) => n + 1)}>
        Save
      </button>
    </div>
  );
}

(
  window as unknown as {
    mountNotices: (id: string, present: boolean, autoFocus?: boolean) => void;
  }
).mountNotices = (id, present, autoFocus = false) => {
  const host = document.getElementById(id);
  if (host) createRoot(host).render(<Probe present={present} autoFocus={autoFocus} />);
};

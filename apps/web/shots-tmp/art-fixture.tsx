import { Button } from "@auction/ui/components/button";
import { Input } from "@auction/ui/components/input";
import { Textarea } from "@auction/ui/components/textarea";
import { createRoot } from "react-dom/client";
import { MarketingFormErrorSummary } from "../../../packages/marketing-ui/src/marketing-form-error-summary";
import { MarketingFormField } from "../../../packages/marketing-ui/src/marketing-form-field";

const ERRORS = [
  { fieldId: "enq-name", message: "Enter your full name" },
  { fieldId: "enq-email", message: "Enter an email address in the format name@example.com" },
  { fieldId: "enq-message", message: "Enter a message so the gallery knows how to help" },
];

function Enquiry() {
  return (
    <form noValidate className="mx-auto flex max-w-xl flex-col gap-5 p-6">
      <h1 className="text-xl font-semibold">Enquire about this work</h1>
      <MarketingFormErrorSummary errors={ERRORS} focusKey={0} />
      <MarketingFormField id="enq-name" label="Full name" error={ERRORS[0]?.message ?? null}>
        {(control) => <Input {...control} defaultValue="" />}
      </MarketingFormField>
      <MarketingFormField id="enq-email" label="Email" error={ERRORS[1]?.message ?? null}>
        {(control) => <Input {...control} defaultValue="not-an-email" />}
      </MarketingFormField>
      <MarketingFormField id="enq-phone" label="Phone" optional>
        {(control) => <Input {...control} defaultValue="" />}
      </MarketingFormField>
      <MarketingFormField id="enq-message" label="Message" error={ERRORS[2]?.message ?? null}>
        {(control) => <Textarea {...control} defaultValue="" rows={4} />}
      </MarketingFormField>
      <Button type="submit">Send enquiry</Button>
    </form>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Enquiry />);

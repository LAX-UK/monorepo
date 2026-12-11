import { LaxComponentSheet } from "@/components/admin/kit/lax-component-sheet";
import { AtgHowItWorks } from "@/components/marketing/atg-how-it-works";
import { KeyValueList, TextLink } from "@auction/staff-ui";
import { TooltipProvider } from "@auction/ui/lax/tooltip";

const LONG_EMAIL = "a.very.long.client.name.with.many.parts@a-long-company-domain.example.co.uk";
const LONG_URL = `https://example.test/documents/${"a".repeat(60)}`;

export default function ShotsPage() {
  return (
    <TooltipProvider>
      <main data-lax-ui="" className="min-h-dvh bg-lax-page px-4 py-8 text-lax-fg md:px-8">
        <div className="mx-auto max-w-[1120px]">
          <LaxComponentSheet densities={["client"]} />
          <div
            id="atg"
            data-lax-density="client"
            className="mt-8 rounded-lax-card border border-lax-line bg-lax-surface p-6"
          >
            <p className="mb-3 text-lax-13 text-lax-muted">Live on ATG</p>
            <AtgHowItWorks label="How bidding on ATG works" />
          </div>
          <div
            id="kv"
            data-lax-density="staff"
            className="mt-8 w-[360px] max-w-full rounded-lax-card border border-lax-line bg-lax-surface p-6"
          >
            <KeyValueList
              items={[
                { label: "Name", value: "Charlotte Hayes" },
                {
                  label: "Email",
                  value: <TextLink href={`mailto:${LONG_EMAIL}`}>{LONG_EMAIL}</TextLink>,
                },
                { label: "Document", value: <TextLink href={LONG_URL}>{LONG_URL}</TextLink> },
              ]}
            />
          </div>
        </div>
      </main>
    </TooltipProvider>
  );
}

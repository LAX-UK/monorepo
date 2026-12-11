import { LaxComponentSheet } from "@/components/admin/kit/lax-component-sheet";
import { AtgHowItWorks } from "@/components/marketing/atg-how-it-works";
import { TooltipProvider } from "@auction/ui/lax/tooltip";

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
        </div>
      </main>
    </TooltipProvider>
  );
}

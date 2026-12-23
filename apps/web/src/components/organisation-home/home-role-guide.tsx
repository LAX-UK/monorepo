import { Disclosure } from "@auction/ui/lax/disclosure";
import { ChevronRight } from "lucide-react";

type Props = {
  /** "What can I do here as an owner?" */
  question: string;
  explanation: string;
};

/**
 * The member's role in one paragraph, opened on request, at the foot of Home. The kit disclosure
 * (native `details`), so the paragraph is in the page when it is closed and no script runs; the
 * kit's motion.css fades it in when opened.
 */
export function HomeRoleGuide({ question, explanation }: Props) {
  return (
    <div data-testid="home-role-guide">
      <Disclosure
        hideChevron
        className="border-t border-lax-line pt-4"
        summaryClassName="inline-flex min-h-11 w-auto justify-start gap-2 py-0 font-[family-name:inherit] font-normal text-lax-muted transition-colors hover:text-lax-fg"
        panelClassName="pb-0 font-[family-name:inherit]"
        title={
          <span className="inline-flex items-center gap-2">
            <ChevronRight
              className="size-3.5 transition-transform group-open/d:rotate-90 motion-reduce:transition-none"
              strokeWidth={1.75}
              aria-hidden
            />
            {question}
          </span>
        }
      >
        <p className="max-w-2xl pb-1 pl-5.5 text-lax-14 leading-6 text-lax-muted">{explanation}</p>
      </Disclosure>
    </div>
  );
}

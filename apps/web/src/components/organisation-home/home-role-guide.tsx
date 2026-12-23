import { ChevronRight } from "lucide-react";

type Props = {
  /** "What can I do here as an owner?" */
  question: string;
  explanation: string;
};

/**
 * The member's role in one paragraph, opened on request, at the foot of Home. Native `details`, so
 * the paragraph is in the page when it is closed and no script runs; the kit's motion.css fades it
 * in when opened.
 */
export function HomeRoleGuide({ question, explanation }: Props) {
  return (
    <details
      data-slot="disclosure"
      className="group border-t border-lax-line pt-4"
      data-testid="home-role-guide"
    >
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lax-control text-lax-14 text-lax-muted transition-colors marker:content-none hover:text-lax-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lax-focus [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
          strokeWidth={1.75}
          aria-hidden
        />
        {question}
      </summary>
      <p className="max-w-2xl pb-1 pl-5.5 text-lax-14 leading-6 text-lax-muted">{explanation}</p>
    </details>
  );
}

import { SignInSplit } from "@/components/sign-in-split";
import { loadAccountSession } from "@/server/application/load-account-session";
import { getLaxAccountContainer } from "@/server/container";
import { ACCOUNT_SIGN_IN_HREF, decideAccountLanding } from "@/server/domain/account-landing";
import { buildAccountLinks } from "@/server/domain/account-links";
import { ButtonLink } from "@auction/ui/lax";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * `/` only speaks when a sign-in came back with an error; otherwise it sends people on (see
 * `decideAccountLanding`). The notice keeps the sign-in pages' frame so the flow stays one piece.
 */
export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const decision = await decideAccountLanding(
    error,
    async () => (await loadAccountSession()).status,
  );
  if (decision.kind === "redirect") redirect(decision.to);

  const { notice } = decision;
  const { support } = buildAccountLinks(getLaxAccountContainer().config);
  return (
    <SignInSplit support={support}>
      <div className="flex flex-col gap-3" role={notice.tone === "error" ? "alert" : "status"}>
        <h1 className="font-headline text-lax-32 font-semibold tracking-tight text-balance sm:text-lax-40">
          {notice.title}
        </h1>
        <p className="text-base leading-7 text-on-surface-variant">{notice.message}</p>
      </div>
      {notice.canRetry ? (
        <ButtonLink href={ACCOUNT_SIGN_IN_HREF} variant="primary" size="lg" className="w-full">
          Try signing in again
        </ButtonLink>
      ) : null}
      {notice.offerContact && support ? (
        <ButtonLink href={support.contact} variant="primary" size="lg" className="w-full">
          Contact us
        </ButtonLink>
      ) : null}
    </SignInSplit>
  );
}

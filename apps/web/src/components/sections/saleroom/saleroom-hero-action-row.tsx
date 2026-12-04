"use client";

import { PaddleLine } from "@/components/sections/saleroom/paddle-line";
import { SaleroomFollowToggle } from "@/components/sections/saleroom/saleroom-follow-toggle";
import {
  RegisterHelperText,
  RegisterOutlineLink,
  SaleroomRegisterToBid,
  registerToBidHeroCaption,
  registerToBidNeedsAgentFormBand,
} from "@/components/sections/saleroom/saleroom-register-to-bid";
import type { KycUserFeedbackDto } from "@/lib/data/dto/dashboard-dtos";
import type { SaleroomRegistrationPaused } from "@/lib/marketing/sale-viewer";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import { saleLifecycleActions } from "@/lib/sale/sale-lifecycle-actions";
import { SALE_HERO_ACTIONS_ID } from "@/lib/sale/sale-phone-bar-visibility";
import {
  type SalePrimaryViewerAction,
  salePrimaryViewerAction,
} from "@/lib/sale/sale-primary-viewer-action";
import type { LegalEntityMemberRole, SaleDeliveryMode } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import Link from "next/link";
import type { ReactNode } from "react";
import type { SaleHeroVM } from "./view-models";

type BuyerEntity = { id: string; displayName: string; memberRole: LegalEntityMemberRole };

type Props = {
  hero: SaleHeroVM;
  isAuthenticated: boolean;
  deliveryMode?: SaleDeliveryMode;
  saleId: string;
  saleHref: string;
  initialFollowing: boolean;
  registerToBid?: {
    show: boolean;
    buyerEntities: BuyerEntity[];
    myRegistrations: {
      buyerLegalEntityId: string;
      status: string;
      bidLimit?: string | null;
      paddleNumber?: number | null;
    }[];
    kycApproved: boolean;
    kycFeedback?: KycUserFeedbackDto | null;
    orgModuleEnabled?: boolean;
    saleCurrency?: string;
    /** Organisations whose state closes registration, said before the person tries. */
    registrationPaused?: readonly SaleroomRegistrationPaused[];
  };
  hasApprovedRegistration?: boolean;
  /** `/me` has not answered: the primary action is only the signed-out guess, so it is held back. */
  viewerPending?: boolean;
  /** Quiet utility (Share) that sits with the actions, after them. */
  utility?: ReactNode;
};

/** The sale's primary action for the person looking, as `salePrimaryViewerAction` decides it. */
function SaleroomHeroPrimaryCta({
  hero,
  deliveryMode,
  action,
  viewerPending = false,
}: {
  hero: SaleHeroVM;
  deliveryMode: SaleDeliveryMode;
  action: SalePrimaryViewerAction | null;
  viewerPending?: boolean;
}) {
  if (!saleAllowsWebBidding(deliveryMode)) {
    const planVisit =
      hero.status === "scheduled" || hero.status === "draft" ? (
        <Button variant="primary" className="shrink-0" asChild>
          <Link href="#plan-visit">Plan your visit</Link>
        </Button>
      ) : null;
    // An in-room sale registers online like any other: the step sits beside the visit plan.
    return (
      <>
        {planVisit}
        {action && !viewerPending ? (
          <RegisterOutlineLink href={action.href}>{action.label}</RegisterOutlineLink>
        ) : null}
      </>
    );
  }
  if (!action) return null;
  if (viewerPending) {
    // Same size as the button it may become, so nothing moves when `/me` answers.
    return (
      <Button variant="primary" className="invisible shrink-0" disabled aria-hidden tabIndex={-1}>
        {action.label}
      </Button>
    );
  }
  if (action.emphasis === "primary") {
    return (
      <Button variant="primary" className="shrink-0" asChild>
        <a href={action.href}>{action.label}</a>
      </Button>
    );
  }
  return <RegisterOutlineLink href={action.href}>{action.label}</RegisterOutlineLink>;
}

/** An in-room sale says the paddle once it is assigned; web-bidding sales show it on the lot page. */
function inRoomPaddle(
  deliveryMode: SaleDeliveryMode,
  registrations: NonNullable<Props["registerToBid"]>["myRegistrations"] | undefined,
): number | null {
  if (saleAllowsWebBidding(deliveryMode)) return null;
  const approved = registrations?.find((r) => r.status === "approved" && r.paddleNumber != null);
  return approved?.paddleNumber ?? null;
}

/** Hero actions: one row, the primary first and Notify me after it, then any caption or register form. */
export function SaleroomHeroActionRow({
  hero,
  isAuthenticated,
  deliveryMode = "online",
  saleId,
  saleHref,
  initialFollowing,
  registerToBid,
  hasApprovedRegistration = false,
  viewerPending = false,
  utility,
}: Props) {
  const actions = saleLifecycleActions(hero.status);
  const registerBase =
    registerToBid?.show && actions.register
      ? {
          show: registerToBid.show,
          isAuthenticated,
          kycApproved: registerToBid.kycApproved,
          kycFeedback: registerToBid.kycFeedback ?? null,
          buyerEntities: registerToBid.buyerEntities,
          deliveryMode,
        }
      : null;

  const caption = registerBase ? registerToBidHeroCaption(registerBase) : null;
  const showAgentForm = registerBase ? registerToBidNeedsAgentFormBand(registerBase) : false;
  const primaryAction = salePrimaryViewerAction({
    status: hero.status,
    deliveryMode,
    registrationOffered: registerToBid?.show === true,
    hasApprovedRegistration,
    saleHref,
    isAuthenticated,
    kycApproved: registerToBid?.kycApproved ?? false,
    kycFeedback: registerToBid?.kycFeedback ?? null,
    buyerEntities: registerToBid?.buyerEntities ?? [],
    orgModuleEnabled: registerToBid?.orgModuleEnabled !== false,
    registrationPaused: registerToBid?.registrationPaused,
  });
  const roomPaddle = inRoomPaddle(deliveryMode, registerToBid?.myRegistrations);

  return (
    <div id={SALE_HERO_ACTIONS_ID} className="flex flex-col gap-4">
      {hasApprovedRegistration ? (
        <span className="inline-flex w-fit items-center rounded border border-primary/30 bg-primary/5 px-3 py-1 font-label text-xs font-medium text-primary">
          You&apos;re registered
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SaleroomHeroPrimaryCta
          hero={hero}
          deliveryMode={deliveryMode}
          action={primaryAction}
          viewerPending={viewerPending}
        />
        {actions.follow ? (
          <SaleroomFollowToggle
            saleId={saleId}
            loginNextPath={saleHref}
            initialFollowing={initialFollowing}
            isAuthenticated={isAuthenticated}
            label="Notify me"
          />
        ) : null}
        {utility}
      </div>
      {roomPaddle != null ? (
        <RegisterHelperText className="max-w-xl text-on-surface-variant">
          <PaddleLine deliveryMode={deliveryMode} paddle={roomPaddle} />
        </RegisterHelperText>
      ) : null}
      {caption ? (
        <RegisterHelperText className="max-w-xl text-on-surface-variant">
          {caption}
        </RegisterHelperText>
      ) : null}
      {isAuthenticated && registerToBid?.show && actions.register
        ? (registerToBid.registrationPaused ?? []).map((paused) => (
            <RegisterHelperText key={paused.id} className="max-w-xl text-on-surface-variant">
              <span data-testid="registration-paused">
                {paused.title}. {paused.line}
                {paused.contact ? (
                  <>
                    {" "}
                    <a
                      href={paused.contact.href}
                      className="font-medium text-inherit underline underline-offset-2"
                    >
                      {paused.contact.label}
                    </a>
                    .
                  </>
                ) : null}
              </span>
            </RegisterHelperText>
          ))
        : null}
      {showAgentForm && registerToBid ? (
        <div id="register-to-bid" className="scroll-mt-[calc(var(--header-height)+1rem)] pt-1">
          <SaleroomRegisterToBid
            saleId={saleId}
            loginNextPath={saleHref}
            isAuthenticated={isAuthenticated}
            show={registerToBid.show}
            buyerEntities={registerToBid.buyerEntities}
            myRegistrations={registerToBid.myRegistrations}
            kycApproved={registerToBid.kycApproved}
            kycFeedback={registerToBid.kycFeedback ?? null}
            orgModuleEnabled={registerToBid.orgModuleEnabled !== false}
            saleCurrency={registerToBid.saleCurrency ?? "GBP"}
            deliveryMode={deliveryMode}
            layout="form"
          />
        </div>
      ) : null}
    </div>
  );
}

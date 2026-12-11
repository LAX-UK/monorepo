"use client";

import { PaddleLine } from "@/components/sections/saleroom/paddle-line";
import { useOverlayTone, useOverlayToneContext } from "@/components/ui/overlay-tone-context";
import { OverlayToneText } from "@/components/ui/overlay-tone-text";
import type { KycUserFeedbackDto } from "@/lib/data/dto/dashboard-dtos";
import { registerForSale } from "@/lib/data/http/sale-registration.client";
import { useErrorPageTitle } from "@/lib/forms/use-form-error-summary";
import { registerToBidAction, registrableEntities } from "@/lib/sale/sale-primary-viewer-action";
import {
  type AgentRegistrationErrors,
  bidLimitForApi,
  validateAgentRegistration,
} from "@/lib/saleroom/agent-registration-input";
import {
  BID_LIMIT_FIELD_LABEL,
  bidLimitFieldHelp,
  bidLimitFieldPlaceholder,
} from "@/lib/saleroom/bid-limit-field-copy";
import { registrationCopyFor } from "@/lib/saleroom/registration-copy";
import {
  overlayOutlineButtonClasses,
  overlayToneProps,
  saleroomHeroActionSizing,
} from "@/lib/ui/overlay-tone-classes";
import type { LegalEntityMemberRole, SaleDeliveryMode } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { ErrorSummary, type ErrorSummaryItem } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { Notice } from "@auction/ui/lax/notice";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";

type Entity = { id: string; displayName: string; memberRole: LegalEntityMemberRole };

export type SaleroomRegisterToBidLayout = "default" | "form";

type RegisterToBidBaseProps = {
  saleId: string;
  loginNextPath: string;
  isAuthenticated: boolean;
  show: boolean;
  buyerEntities: Entity[];
  myRegistrations: {
    buyerLegalEntityId: string;
    status: string;
    bidLimit?: string | null;
    paddleNumber?: number | null;
    checkedInAt?: string | null;
  }[];
  kycApproved: boolean;
  kycFeedback?: KycUserFeedbackDto | null;
  orgModuleEnabled?: boolean;
  saleCurrency?: string;
  /** Decides who registers and the words used; left out, the web-bidding rules apply. */
  deliveryMode?: SaleDeliveryMode | undefined;
};

type Props = RegisterToBidBaseProps & {
  layout?: SaleroomRegisterToBidLayout;
};

/** The profiles that register for this sale: buyer agents, or everyone who may bid in a room. */
function registrableEntitiesFrom(buyerEntities: Entity[], deliveryMode?: SaleDeliveryMode) {
  return registrableEntities(buyerEntities, deliveryMode);
}

/** Hero band 2 caption when KYC blocks bidding. */
export function registerToBidHeroCaption({
  show,
  isAuthenticated,
  kycApproved,
  kycFeedback = null,
}: Pick<RegisterToBidBaseProps, "show" | "isAuthenticated" | "kycApproved" | "kycFeedback">):
  | string
  | null {
  if (!show || !isAuthenticated || kycApproved) return null;
  return kycFeedback?.detail ?? null;
}

/** Whether the agent registration form should render in hero band 3. */
export function registerToBidNeedsAgentFormBand({
  show,
  isAuthenticated,
  kycApproved,
  buyerEntities,
  deliveryMode,
}: Pick<
  RegisterToBidBaseProps,
  "show" | "isAuthenticated" | "kycApproved" | "buyerEntities" | "deliveryMode"
>): boolean {
  if (!show || !isAuthenticated || !kycApproved) return false;
  if (buyerEntities.length === 0) return false;
  return registrableEntitiesFrom(buyerEntities, deliveryMode).length > 0;
}

export function RegisterHelperText({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const inFrame = useOverlayToneContext() != null;
  if (inFrame) {
    return (
      <OverlayToneText
        variant="muted"
        className={cn("max-w-sm font-body text-xs text-pretty", className)}
      >
        {children}
      </OverlayToneText>
    );
  }
  return (
    <p className={cn("max-w-sm font-body text-xs text-on-surface-variant text-pretty", className)}>
      {children}
    </p>
  );
}

export function RegisterOutlineLink({ href, children }: { href: string; children: ReactNode }) {
  const inFrame = useOverlayToneContext() != null;
  const overlayTone = useOverlayTone("contentBlock");
  const useFullPageNav = href.startsWith("/api/auth/login");
  if (inFrame) {
    const className = cn(
      overlayOutlineButtonClasses(
        overlayTone,
        cn(saleroomHeroActionSizing, "shrink-0 justify-center"),
      ),
      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-product-accent",
    );
    if (useFullPageNav) {
      return (
        <a href={href} className={className} {...overlayToneProps(overlayTone)}>
          {children}
        </a>
      );
    }
    return (
      <Link href={href} className={className} {...overlayToneProps(overlayTone)}>
        {children}
      </Link>
    );
  }
  return (
    <Button asChild variant="secondary" className={cn(saleroomHeroActionSizing, "shrink-0")}>
      {useFullPageNav ? <a href={href}>{children}</a> : <Link href={href}>{children}</Link>}
    </Button>
  );
}

/** The summary's lines, in the order the fields appear on the page. */
function registrationSummary(
  errors: AgentRegistrationErrors,
  fieldIds: { entityId: string; bidLimit: string },
): ErrorSummaryItem[] {
  const items: ErrorSummaryItem[] = [];
  if (errors.entityId) items.push({ fieldId: fieldIds.entityId, message: errors.entityId });
  if (errors.bidLimit) items.push({ fieldId: fieldIds.bidLimit, message: errors.bidLimit });
  return items;
}

function AgentRegistrationForm({
  saleId,
  saleCurrency,
  agentEntities,
  myRegistrations,
  statusByLe,
  deliveryMode,
}: {
  saleId: string;
  deliveryMode?: SaleDeliveryMode | undefined;
  saleCurrency: string;
  agentEntities: Entity[];
  myRegistrations: RegisterToBidBaseProps["myRegistrations"];
  statusByLe: Map<string, string>;
}) {
  const router = useRouter();
  const copy = registrationCopyFor(deliveryMode);
  const [entityId, setEntityId] = useState("");
  const [bidLimit, setBidLimit] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AgentRegistrationErrors>({});
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [loading, setLoading] = useState(false);

  const fieldIds = {
    entityId: `register-entity-${saleId}`,
    bidLimit: `register-bid-limit-${saleId}`,
  };
  const summary = registrationSummary(fieldErrors, fieldIds);
  useErrorPageTitle(summary.length > 0);
  const selectedStatus = entityId ? statusByLe.get(entityId) : undefined;

  function clearFieldError(field: keyof AgentRegistrationErrors) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const { [field]: _cleared, ...rest } = current;
      return rest;
    });
  }

  function onEntityChange(id: string) {
    setEntityId(id);
    if (id) clearFieldError("entityId");
    const reg = myRegistrations.find((r) => r.buyerLegalEntityId === id);
    setBidLimit(reg?.bidLimit?.replace(/\.00$/, "") ?? "");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    const checked = validateAgentRegistration({ entityId, bidLimit });
    if (!checked.ok) {
      setFieldErrors(checked.errors);
      setFailedSubmits((count) => count + 1);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const body: { buyerLegalEntityId: string; bidLimit?: number } = {
        buyerLegalEntityId: checked.entityId,
      };
      if (checked.bidLimitPence !== null) body.bidLimit = bidLimitForApi(checked.bidLimitPence);
      const result = await registerForSale(saleId, body);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessage(
        selectedStatus === "pending" || selectedStatus === "approved"
          ? "Registration updated."
          : "Registration submitted. Our team will review it shortly.",
      );
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      noValidate
      className="flex w-full min-w-0 max-w-md flex-col gap-2 rounded-md border border-outline-variant/30 bg-surface-container-low/40 p-3 sm:max-w-sm"
    >
      <p className="font-label text-xs text-on-surface-variant">{copy.formTitle}</p>
      <p className="font-body text-xs text-on-surface-variant">{copy.formIntro}</p>
      <ErrorSummary errors={summary} focusKey={failedSubmits} />
      <Field label="Buying as" id={fieldIds.entityId} error={fieldErrors.entityId}>
        <NativeSelect
          value={entityId}
          onValueChange={onEntityChange}
          options={[
            { value: "", label: "Select an account…" },
            ...agentEntities.map((e) => ({ value: e.id, label: e.displayName })),
          ]}
        />
      </Field>
      {entityId && selectedStatus ? (
        <p className="font-body text-xs text-secondary">
          Status for this sale:{" "}
          <span className="font-medium text-on-surface">{selectedStatus}</span>
        </p>
      ) : null}
      <Field
        label={BID_LIMIT_FIELD_LABEL}
        description={bidLimitFieldHelp(saleCurrency)}
        optional
        id={fieldIds.bidLimit}
        error={fieldErrors.bidLimit}
      >
        <TextInput
          inputMode="decimal"
          autoComplete="off"
          value={bidLimit}
          onChange={(ev) => {
            setBidLimit(ev.target.value);
            clearFieldError("bidLimit");
          }}
          placeholder={bidLimitFieldPlaceholder(saleCurrency)}
        />
      </Field>
      {error ? (
        <Notice tone="danger" alert title="We couldn't submit your registration">
          {error}
        </Notice>
      ) : null}
      {message ? <Notice tone="success" title={message} /> : null}
      <Button variant="primary" type="submit" disabled={loading} className="w-full sm:w-auto">
        {loading ? "Submitting…" : "Submit registration"}
      </Button>
    </form>
  );
}

export function SaleroomRegisterToBid({
  saleId,
  loginNextPath,
  isAuthenticated,
  show,
  buyerEntities,
  myRegistrations,
  kycApproved,
  kycFeedback = null,
  orgModuleEnabled = true,
  saleCurrency = "GBP",
  deliveryMode,
  layout = "default",
}: Props) {
  const statusByLe = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of myRegistrations) {
      m.set(r.buyerLegalEntityId, r.status);
    }
    return m;
  }, [myRegistrations]);

  const agentEntities = useMemo(
    () => registrableEntitiesFrom(buyerEntities, deliveryMode),
    [buyerEntities, deliveryMode],
  );

  const registerProps: RegisterToBidBaseProps = {
    saleId,
    loginNextPath,
    isAuthenticated,
    show,
    buyerEntities,
    myRegistrations,
    kycApproved,
    kycFeedback,
    orgModuleEnabled,
    saleCurrency,
    deliveryMode,
  };

  if (!show) return null;

  if (layout === "form") {
    if (!registerToBidNeedsAgentFormBand(registerProps)) return null;
    return (
      <AgentRegistrationForm
        saleId={saleId}
        saleCurrency={saleCurrency}
        agentEntities={agentEntities}
        myRegistrations={myRegistrations}
        statusByLe={statusByLe}
        deliveryMode={deliveryMode}
      />
    );
  }

  // The hero shows the link itself (from `salePrimaryViewerAction`); this keeps the words that go
  // with it where the sale page has no hero (the lot page's bid gate).
  const action = registerToBidAction({
    saleHref: loginNextPath,
    isAuthenticated,
    kycApproved,
    kycFeedback,
    buyerEntities,
    orgModuleEnabled,
    ...(deliveryMode ? { deliveryMode } : {}),
  });
  const link = action ? (
    <RegisterOutlineLink href={action.href}>{action.label}</RegisterOutlineLink>
  ) : null;

  if (!isAuthenticated) return link;

  if (!kycApproved) {
    return (
      <div className="flex min-w-0 max-w-md flex-col gap-2 sm:max-w-sm">
        {kycFeedback?.detail ? <RegisterHelperText>{kycFeedback.detail}</RegisterHelperText> : null}
        {link}
      </div>
    );
  }

  if (buyerEntities.length === 0) {
    return (
      link ?? <RegisterHelperText>Organisation buyer profiles are coming soon.</RegisterHelperText>
    );
  }

  const assignedPaddle = myRegistrations.find(
    (registration) => registration.status === "approved" && registration.paddleNumber != null,
  )?.paddleNumber;

  if (assignedPaddle != null) {
    return (
      <RegisterHelperText>
        <PaddleLine deliveryMode={deliveryMode} paddle={assignedPaddle} />
      </RegisterHelperText>
    );
  }

  if (agentEntities.length === 0) {
    if (!orgModuleEnabled) {
      return (
        <RegisterHelperText>
          Bidding on this sale needs a buyer-agent profile. Organisation buyer profiles are coming
          soon.
        </RegisterHelperText>
      );
    }
    return (
      <RegisterHelperText>
        Bidding online? Sign in and verify your identity — no extra registration needed for private
        collectors. Buyer agents can{" "}
        <Link href="/onboarding/organisation" className="text-link underline">
          set up an organisation profile
        </Link>{" "}
        to register here.
      </RegisterHelperText>
    );
  }

  return (
    <AgentRegistrationForm
      saleId={saleId}
      saleCurrency={saleCurrency}
      agentEntities={agentEntities}
      myRegistrations={myRegistrations}
      statusByLe={statusByLe}
      deliveryMode={deliveryMode}
    />
  );
}

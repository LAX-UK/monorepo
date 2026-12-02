"use client";

import { useAuthHeaderLinks } from "@/lib/auth/use-auth-header-links";
import type { MarketingPromptVariant } from "@/lib/marketing/prompts/types";
import { sellIntakeHref, sellRegisterHref } from "@/lib/marketing/sell-intake";
import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import { TextLink } from "@auction/ui/lax/text-link";
import Image from "next/image";
import Link from "next/link";

const CONTENT = {
  selling: {
    title: "Have something special to sell?",
    description: "Tell us a little about it and our specialists can help you explore your options.",
    cta: "Explore selling",
    image: "/images/marketing-prompts/selling.webp",
    imageAvif: "/images/marketing-prompts/selling.avif",
    imageAlt: "",
  },
  signup: {
    title: "Discover art worth collecting",
    description:
      "Discover exceptional art, follow artists, and find pieces worth collecting, all in one place.",
    cta: "Create account",
    image: "/images/marketing-prompts/signup.webp",
    imageAvif: "/images/marketing-prompts/signup.avif",
    imageAlt: "",
  },
} as const;

export function MarketingPromptDialog({
  open,
  variant,
  isAuthenticated,
  onDismiss,
  onCta,
}: {
  open: boolean;
  variant: MarketingPromptVariant;
  isAuthenticated: boolean;
  onDismiss: () => void;
  onCta: () => void;
}) {
  const authLinks = useAuthHeaderLinks();
  const content = CONTENT[variant];
  const primaryHref =
    variant === "selling"
      ? isAuthenticated
        ? sellIntakeHref()
        : sellRegisterHref()
      : authLinks.registerHref;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onDismiss();
      }}
      title={content.title}
      description={content.description}
      size="2xl"
      bleed
    >
      <div
        data-testid="marketing-prompt-dialog"
        data-variant={variant}
        className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)]"
      >
        <div className="order-last flex flex-col items-start justify-center px-6 py-7 md:order-first md:min-h-[27.5rem] md:px-10 md:py-10 md:pr-12">
          {/* The dialog reads its title and description aloud already; these are the sighted copy of them. */}
          <p
            aria-hidden
            className="m-0 max-w-md text-left font-lax-display text-lax-28 leading-[1.12] font-medium tracking-tight text-lax-fg md:text-[2.75rem] md:leading-[1.16]"
          >
            {content.title}
          </p>
          <p
            aria-hidden
            className="mt-4 mb-0 max-w-md text-left text-lax-16 leading-relaxed text-lax-fg md:mt-6 md:text-lax-18"
          >
            {content.description}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Button asChild variant="secondary" size="lg">
              <Link href={primaryHref} onClick={onCta}>
                {content.cta}
              </Link>
            </Button>
            {variant === "signup" ? (
              <TextLink href={authLinks.signInHref} Link={Link} onClick={onCta}>
                Sign in
              </TextLink>
            ) : null}
          </div>
        </div>

        <div className="relative order-first h-44 overflow-hidden bg-lax-sunken md:order-last md:h-full md:min-h-[27.5rem]">
          <picture>
            <source srcSet={content.imageAvif} type="image/avif" />
            <Image
              src={content.image}
              alt={content.imageAlt}
              fill
              sizes="(max-width: 767px) 100vw, 55vw"
              loading="lazy"
              className="object-cover"
            />
          </picture>
        </div>
      </div>
    </Dialog>
  );
}

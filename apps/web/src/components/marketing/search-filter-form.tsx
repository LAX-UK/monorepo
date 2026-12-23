"use client";

import { trackSearch } from "@/lib/analytics/events";
import { searchFailureCopy } from "@/lib/forms/error-copy";
import { lazyResolver, lazyResolverFailure } from "@/lib/forms/lazy-resolver";
import type { SearchEndingWindow } from "@/lib/marketing/parse-search-params";
import { useMarketingFormErrors } from "@auction/marketing-ui/use-marketing-form-errors";
import type { LotStatus } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { cn } from "@auction/ui/lib/utils";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { useForm } from "react-hook-form";
import type { SearchFilterValues } from "./search-filter-form.validation";

const searchFilterResolver = lazyResolver<SearchFilterValues>(
  () => import("./search-filter-form.validation").then((m) => m.searchFilterResolver),
  { failureMessage: searchFailureCopy },
);

export function SearchFilterForm({
  initialQ,
  sort,
  categoryId,
  view,
  status,
  ending,
  variant = "default",
  onSubmitted,
  formId,
  inputId = "search-q",
}: {
  initialQ: string;
  sort: string;
  categoryId?: string | undefined;
  /** Preserved across submit (catalogue layout). */
  view?: string | undefined;
  status?: LotStatus;
  ending?: SearchEndingWindow;
  /** `hero` / `sheet` drop outer margin; `sheet` hides the inline submit (use sheet Apply). */
  variant?: "default" | "hero" | "sheet";
  onSubmitted?: () => void;
  formId?: string;
  inputId?: string;
}) {
  const router = useRouter();
  const form = useForm<SearchFilterValues>({
    resolver: searchFilterResolver,
    defaultValues: { q: initialQ },
  });

  // Keywords is the one field that can fail, so its message sits under it and focus goes to it.
  const errors = useMarketingFormErrors({ q: inputId });
  const loadFailure = lazyResolverFailure(form.formState.errors);
  const isSheet = variant === "sheet";
  const showSubmit = !isSheet;

  return (
    <form
      onFocus={searchFilterResolver.preload}
      id={formId}
      className={
        variant === "default"
          ? "mb-6 flex flex-col gap-3 sm:flex-row sm:items-end"
          : "flex flex-col gap-3 sm:flex-row sm:items-end"
      }
      onSubmit={form.handleSubmit(
        (values) => {
          errors.fail({});
          const params = new URLSearchParams();
          params.set("offset", "0");
          if (sort !== "endingAsc") params.set("sort", sort);
          if (categoryId) params.set("categoryId", categoryId);
          if (status) params.set("status", status);
          if (ending) params.set("ending", ending);
          const qTrim = values.q.trim();
          if (qTrim) {
            trackSearch(qTrim);
            params.set("q", qTrim);
          }
          if (view && (view === "grid" || view === "card" || view === "list")) {
            params.set("view", view);
          }
          router.push(`/search?${params.toString()}`);
          onSubmitted?.();
        },
        (invalid) => errors.fail(invalid.q?.message ? { q: invalid.q.message } : {}),
      )}
      noValidate
    >
      <Field
        label="Keywords"
        optional
        quiet
        id={inputId}
        error={errors.messages.q ?? loadFailure}
        announce={errors.announce || Boolean(loadFailure)}
        className="min-w-0 flex-1"
      >
        <TextInput
          type="search"
          enterKeyHint="search"
          placeholder="Search by lot title…"
          {...form.register("q", { onChange: () => errors.clear("q") })}
        />
      </Field>
      {showSubmit ? (
        <Button type="submit" variant="primary" className="shrink-0">
          Search
        </Button>
      ) : null}
    </form>
  );
}

/** Desktop-only inline keyword search on `/search` (mobile/tablet use the filter sheet). */
export function SearchFilterFormDesktop(
  props: Omit<ComponentProps<typeof SearchFilterForm>, "variant">,
) {
  return (
    <div className={cn("mb-6 hidden lg:block")}>
      <SearchFilterForm {...props} variant="hero" inputId="search-q" />
    </div>
  );
}

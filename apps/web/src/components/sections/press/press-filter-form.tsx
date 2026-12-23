"use client";

import { searchFailureCopy } from "@/lib/forms/error-copy";
import { lazyResolver, lazyResolverFailure } from "@/lib/forms/lazy-resolver";
import {
  PRESS_FILTER_ALL,
  PRESS_MENTION_TYPE_OPTIONS,
  type PressHubParams,
  buildPressHubQuery,
  formatPressArticleCount,
  pressFilterFormValuesToHubParams,
  pressHubParamsToFilterFormValues,
} from "@/lib/marketing/press-params";
import { useMarketingFormErrors } from "@auction/marketing-ui/use-marketing-form-errors";
import { Button } from "@auction/ui/lax/button";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { cn } from "@auction/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import type { PressFilterValues } from "./press-filter-form.validation";

const pressFilterResolver = lazyResolver<PressFilterValues>(
  () => import("./press-filter-form.validation").then((m) => m.pressFilterResolver),
  { failureMessage: searchFailureCopy },
);

type Props = {
  initialParams: PressHubParams;
  years: number[];
  resultCount?: number;
  /** `sheet` hides inline submit — use sheet Apply instead. */
  variant?: "default" | "sheet";
  onSubmitted?: () => void;
  formId?: string;
  inputId?: string;
  yearSelectId?: string;
  mentionTypeSelectId?: string;
  className?: string;
};

export function PressFilterForm({
  initialParams,
  years,
  resultCount,
  variant = "default",
  onSubmitted,
  formId,
  inputId = "press-q",
  yearSelectId = "press-year",
  mentionTypeSelectId = "press-mention-type",
  className,
}: Props) {
  const router = useRouter();
  const form = useForm<PressFilterValues>({
    resolver: pressFilterResolver,
    defaultValues: pressHubParamsToFilterFormValues(initialParams),
  });

  useEffect(() => {
    form.reset(pressHubParamsToFilterFormValues(initialParams));
  }, [initialParams, form]);

  // Search is the one field that can fail (year and type are chosen from a list), so its message
  // sits under it and focus goes to it.
  const errors = useMarketingFormErrors({ q: inputId });
  const loadFailure = lazyResolverFailure(form.formState.errors);
  const isSheet = variant === "sheet";
  const resultCountLabel = resultCount != null ? formatPressArticleCount(resultCount) : null;
  const yearOptions = [
    { value: "", label: "All years" },
    ...years.map((year) => ({ value: String(year), label: String(year) })),
  ];
  const typeOptions = [
    { value: PRESS_FILTER_ALL, label: "All types" },
    ...PRESS_MENTION_TYPE_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
  ];

  return (
    <form
      onFocus={pressFilterResolver.preload}
      id={formId}
      className={cn(
        isSheet
          ? "flex flex-col gap-5"
          : "flex flex-col gap-3 lg:grid lg:w-full lg:grid-cols-[minmax(14rem,1fr)_10rem_10rem_auto] lg:items-end lg:gap-3",
        className,
      )}
      onSubmit={form.handleSubmit(
        (values) => {
          errors.fail({});
          router.push(buildPressHubQuery(pressFilterFormValuesToHubParams(values)));
          onSubmitted?.();
        },
        (invalid) => errors.fail(invalid.q?.message ? { q: invalid.q.message } : {}),
      )}
      noValidate
    >
      <div className="flex min-w-0 flex-col gap-2">
        <Field
          label="Search"
          optional
          quiet
          id={inputId}
          error={errors.messages.q ?? loadFailure}
          announce={errors.announce || Boolean(loadFailure)}
        >
          <TextInput
            type="search"
            placeholder="Outlet, headline, sale…"
            {...form.register("q", { onChange: () => errors.clear("q") })}
          />
        </Field>
        {resultCountLabel ? (
          <p className="text-lax-12 font-medium text-lax-muted tabular-nums" aria-live="polite">
            {resultCountLabel}
          </p>
        ) : null}
      </div>
      <Field label="Year" optional quiet id={yearSelectId} className="min-w-0">
        <Controller
          control={form.control}
          name="year"
          render={({ field }) => (
            <NativeSelect
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              options={yearOptions}
            />
          )}
        />
      </Field>
      <Field label="Coverage type" optional quiet id={mentionTypeSelectId} className="min-w-0">
        <Controller
          control={form.control}
          name="mentionType"
          render={({ field }) => (
            <NativeSelect
              value={field.value || PRESS_FILTER_ALL}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              options={typeOptions}
            />
          )}
        />
      </Field>
      {!isSheet ? (
        <Button type="submit" variant="primary" className="w-full shrink-0 lg:w-auto">
          Apply
        </Button>
      ) : null}
    </form>
  );
}

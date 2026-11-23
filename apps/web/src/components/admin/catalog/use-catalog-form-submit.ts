"use client";

import { validateWizardStep } from "@/lib/forms/validate-wizard-step";
import type { TransitionStartFunction } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import type { z as zod } from "zod";

export async function validateAllCatalogWizardSteps<T extends FieldValues>(
  form: UseFormReturn<T>,
  formSchema: zod.ZodType<T>,
  stepFields: readonly (readonly Path<T>[])[],
  wizardGoTo: (index: number) => void,
  options: { focus?: boolean } = {},
): Promise<boolean> {
  for (let i = 0; i < stepFields.length; i++) {
    const fields = stepFields[i];
    if (fields?.length && !(await validateWizardStep(form, formSchema, [...fields], options))) {
      wizardGoTo(i);
      return false;
    }
  }
  return true;
}

/** Wrap async submit work in a React transition. */
export function runCatalogFormTransition(
  startTransition: TransitionStartFunction,
  task: () => void | Promise<void>,
): void {
  startTransition(() => {
    void task();
  });
}

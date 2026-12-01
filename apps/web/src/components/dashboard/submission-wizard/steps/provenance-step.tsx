"use client";

import type { StepProps } from "@/components/dashboard/submission-wizard/step-props";
import { Button } from "@auction/ui/lax/button";
import { Field } from "@auction/ui/lax/field";
import { TextArea, TextInput } from "@auction/ui/lax/input";
import { Plus, Trash2 } from "lucide-react";
import { Controller, useFieldArray } from "react-hook-form";

export function ProvenanceStep({ form }: StepProps) {
  const provenanceFields = useFieldArray({ control: form.control, name: "provenance" });
  const exhibitionFields = useFieldArray({ control: form.control, name: "exhibitions" });

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div>
          <h3 className="font-headline text-lg font-semibold text-on-surface">Provenance</h3>
          <p className="font-body text-sm text-on-surface-variant">
            Optional. Add ownership history — newest first if you prefer.
          </p>
        </div>
        {provenanceFields.fields.length === 0 ? (
          <p className="rounded-lg border border-dashed border-outline-variant/30 px-4 py-3 text-sm text-on-surface-variant">
            No provenance entries yet. Skip if unknown; specialists can follow up.
          </p>
        ) : (
          <ul className="space-y-4">
            {provenanceFields.fields.map((row, index) => (
              <li
                key={row.id}
                className="space-y-3 rounded-lg border border-border-hairline bg-surface-container-low/40 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-xs font-semibold text-on-surface-variant">
                    Entry {index + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => provenanceFields.remove(index)}
                    aria-label={`Remove provenance entry ${index + 1}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
                <Controller
                  control={form.control}
                  name={`provenance.${index}.period`}
                  render={({ field, fieldState }) => (
                    <Field label="Period" optional error={fieldState.error?.message}>
                      <TextInput placeholder="e.g. 2022" {...field} />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name={`provenance.${index}.note`}
                  render={({ field, fieldState }) => (
                    <Field label="Note" error={fieldState.error?.message}>
                      <TextArea rows={2} {...field} />
                    </Field>
                  )}
                />
              </li>
            ))}
          </ul>
        )}
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => provenanceFields.append({ period: "", note: "" })}
        >
          <Plus className="mr-1 size-4" aria-hidden />
          Add provenance entry
        </Button>
      </section>

      <section className="space-y-4">
        <div>
          <h3 className="font-headline text-lg font-semibold text-on-surface">Exhibitions</h3>
          <p className="font-body text-sm text-on-surface-variant">Optional exhibition history.</p>
        </div>
        {exhibitionFields.fields.length === 0 ? (
          <p className="rounded-lg border border-dashed border-outline-variant/30 px-4 py-3 text-sm text-on-surface-variant">
            No exhibitions listed. You can add them later while the consignment is still a draft.
          </p>
        ) : (
          <ul className="space-y-4">
            {exhibitionFields.fields.map((row, index) => (
              <li
                key={row.id}
                className="space-y-3 rounded-lg border border-border-hairline bg-surface-container-low/40 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-xs font-semibold text-on-surface-variant">
                    Exhibition {index + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => exhibitionFields.remove(index)}
                    aria-label={`Remove exhibition ${index + 1}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Controller
                    control={form.control}
                    name={`exhibitions.${index}.year`}
                    render={({ field, fieldState }) => (
                      <Field label="Year" optional error={fieldState.error?.message}>
                        <TextInput placeholder="2023" {...field} />
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name={`exhibitions.${index}.venue`}
                    render={({ field, fieldState }) => (
                      <Field label="Venue" error={fieldState.error?.message}>
                        <TextInput placeholder="Gallery or museum" {...field} />
                      </Field>
                    )}
                  />
                </div>
                <Controller
                  control={form.control}
                  name={`exhibitions.${index}.note`}
                  render={({ field, fieldState }) => (
                    <Field label="Note" optional error={fieldState.error?.message}>
                      <TextArea rows={2} {...field} />
                    </Field>
                  )}
                />
              </li>
            ))}
          </ul>
        )}
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => exhibitionFields.append({ year: "", venue: "", note: "" })}
        >
          <Plus className="mr-1 size-4" aria-hidden />
          Add exhibition
        </Button>
      </section>
    </div>
  );
}

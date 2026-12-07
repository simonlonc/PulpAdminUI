"use client";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import type { PulpRemoteField } from "@/lib/pulp-plugins";

export type RepositoryExtraFieldsProps = {
  fields: readonly PulpRemoteField[];
  value: Record<string, string | boolean | null>;
  onChange: (value: Record<string, string | boolean | null>) => void;
  disabled?: boolean;
};

/** One checkbox or text input per field of a plugin's editableRepoFields, for the forms that cannot hard-code them. */
export function RepositoryExtraFields({ fields, value, onChange, disabled }: RepositoryExtraFieldsProps) {
  const setExtra = (name: string, v: string | boolean) => onChange({ ...value, [name]: v });

  return (
    <>
      {fields.map((field) =>
        field.type === "boolean" ? (
          <label key={field.name} className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value[field.name] === true}
              disabled={disabled}
              onChange={(e) => setExtra(field.name, e.target.checked)}
            />
            {field.label}
          </label>
        ) : (
          <FormField key={field.name} label={`${field.label} (optional)`}>
            <Input
              value={typeof value[field.name] === "string" ? (value[field.name] as string) : ""}
              disabled={disabled}
              onChange={(e) => setExtra(field.name, e.target.value)}
            />
          </FormField>
        )
      )}
    </>
  );
}

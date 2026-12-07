"use client";

import Link from "next/link";
import { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import type { PulpRemoteField } from "@/lib/pulp-plugins";
import { RemoteSelect } from "./remote-select";
import { RetainCheckpointsSection } from "./retain-checkpoints-section";
import type { PulpRemote, RepositoryUpdatePayload } from "@/services/pulp/types";

const textareaClass =
  "min-h-[5rem] w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export type RepositoryEditGenericFormProps = {
  value: RepositoryUpdatePayload;
  onChange: (value: RepositoryUpdatePayload) => void;
  remotes: PulpRemote[];
  /** The plugin's editableRepoFields: one checkbox or text input each, stored in `value.extra`. */
  fields: readonly PulpRemoteField[];
  supportsPublish: boolean;
  pulpHref: string;
  canOnRepo: (href: string, verb: string) => boolean;
  isSubmitting: boolean;
  saveAlsoPublish: boolean;
  setSaveAlsoPublish: (value: boolean) => void;
  saveAlsoDistribute: boolean;
  setSaveAlsoDistribute: (value: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** The edit form for every family without a hand-written one: the common fields plus the plugin's editable extras. */
export function RepositoryEditGenericForm({
  value: repo,
  onChange: setRepo,
  remotes,
  fields,
  supportsPublish,
  pulpHref,
  canOnRepo,
  isSubmitting,
  saveAlsoPublish,
  setSaveAlsoPublish,
  saveAlsoDistribute,
  setSaveAlsoDistribute,
  onSubmit,
}: RepositoryEditGenericFormProps) {
  const extra = repo.extra ?? {};
  const setExtra = (name: string, v: string | boolean) => setRepo({ ...repo, extra: { ...extra, [name]: v } });

  return (
    <form className="flex max-w-lg flex-col gap-4" onSubmit={onSubmit}>
      <FormField label="Name">
        <Input
          value={repo.name}
          onChange={(e) => setRepo({ ...repo, name: e.target.value })}
          required
        />
      </FormField>
      <FormField label="Description">
        <textarea
          className={textareaClass}
          value={repo.description ?? ""}
          onChange={(e) =>
            setRepo({
              ...repo,
              description: e.target.value === "" ? null : e.target.value,
            })
          }
          rows={3}
        />
      </FormField>
      <FormField label="Retain repository versions">
        <Input
          type="number"
          min={0}
          placeholder="empty = no limit"
          value={repo.retain_repo_versions === null ? "" : repo.retain_repo_versions}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "") {
              setRepo({ ...repo, retain_repo_versions: null });
              return;
            }
            const n = Number(v);
            setRepo({
              ...repo,
              retain_repo_versions: Number.isFinite(n) ? Math.trunc(n) : null,
            });
          }}
        />
      </FormField>
      <FormField label="Remote (Pulp href)">
        <RemoteSelect
          value={repo.remote}
          remotes={remotes}
          onChange={(v) => setRepo({ ...repo, remote: v })}
        />
      </FormField>
      {fields.map((field) =>
        field.type === "boolean" ? (
          <label key={field.name} className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={extra[field.name] === true}
              onChange={(e) => setExtra(field.name, e.target.checked)}
            />
            {field.label}
          </label>
        ) : (
          <FormField key={field.name} label={`${field.label} (optional)`}>
            <Input
              value={typeof extra[field.name] === "string" ? (extra[field.name] as string) : ""}
              onChange={(e) => setExtra(field.name, e.target.value)}
            />
          </FormField>
        )
      )}
      <RetainCheckpointsSection
        value={repo.retain_checkpoints}
        onChange={(v) => setRepo({ ...repo, retain_checkpoints: v })}
      />
      <div className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          After save
        </p>
        {supportsPublish ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={saveAlsoPublish}
              onChange={(e) => setSaveAlsoPublish(e.target.checked)}
            />
            Publish repository
          </label>
        ) : null}
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={saveAlsoDistribute}
            onChange={(e) => setSaveAlsoDistribute(e.target.checked)}
          />
          Create or update distribution
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isSubmitting || !canOnRepo(pulpHref, "change")}>
          {isSubmitting ? "Saving…" : "Save"}
        </Button>
        <Link
          href="/repositories/list"
          className="inline-flex items-center rounded-md border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Back to list
        </Link>
        <Link
          href={`/repositories/content?pulp_href=${encodeURIComponent(pulpHref)}`}
          className="inline-flex items-center rounded-md border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Content
        </Link>
      </div>
    </form>
  );
}

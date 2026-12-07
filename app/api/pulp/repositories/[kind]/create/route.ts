import { pulpFetch } from "@/lib/pulp";
import { findPulpPluginIn, type PulpPluginDescriptor } from "@/lib/pulp-plugins";
import { getPulpPluginRegistry } from "@/lib/pulp-plugin-registry";
import { PulpApiError, readJsonBody, withPulpAuth } from "@/app/api/pulp/_helpers";
import { retainCheckpointsProblem, retainRepoVersionsProblem } from "@/lib/repository-edit-form";
import { TaskRefResponse } from "../../_server";

function trimOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t === "" ? null : t;
}

function parseLabels(value: unknown): Record<string, string> | null {
  if (value === null || value === undefined) return {};
  if (typeof value !== "object" || Array.isArray(value)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v !== "string") return null;
    out[k] = v;
  }
  return out;
}

function parseNullableInt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && value.trim() === "") return null;
  if (typeof value === "string") {
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Common create fields plus the plugin's extraRepoFields and editableRepoFields (see lib/pulp-plugins.ts).
 * Deprecated/read-only RPM fields (checksum types, gpgcheck, sqlite_metadata) must not
 * be sent on create (pulp_rpm 3.30+), so they are skipped here even though PATCH sends them.
 */
function buildCreateBody(
  plugin: PulpPluginDescriptor,
  raw: Record<string, unknown>,
  name: string,
  labels: Record<string, string>,
  description: string | null
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    pulp_labels: labels,
    name,
    description,
    retain_repo_versions: parseNullableInt(raw.retain_repo_versions),
    retain_checkpoints: raw.retain_checkpoints ?? null,
    remote: trimOrNull(raw.remote),
  };

  for (const field of plugin.extraRepoFields) {
    switch (field) {
      case "autopublish":
        body.autopublish = Boolean(raw.autopublish);
        break;
      case "metadata_signing_service":
        body.metadata_signing_service = trimOrNull(raw.metadata_signing_service);
        break;
      case "retain_package_versions": {
        // Pulp rpm: retain_package_versions is a non-null integer (0 = keep all versions).
        const parsed = parseNullableInt(raw.retain_package_versions);
        body.retain_package_versions = parsed === null ? 0 : parsed >= 0 ? parsed : 0;
        break;
      }
      case "manifest":
        body.manifest = trimOrNull(raw.manifest);
        break;
    }
  }

  // The generic edit form's fields (see editableRepoFields), sent only when the body names them,
  // so a form that does not render a field never sets it. A derived kind's extraRepoFields lists
  // these same names, and the switch above may already have written one (autopublish, say) from
  // a top-level key the create dialog never sends, so the value in `extra` wins.
  const extra =
    raw.extra && typeof raw.extra === "object" && !Array.isArray(raw.extra)
      ? (raw.extra as Record<string, unknown>)
      : {};
  for (const field of plugin.editableRepoFields ?? []) {
    if (!Object.hasOwn(extra, field.name)) continue;
    const value = extra[field.name];
    body[field.name] =
      field.type === "boolean" ? Boolean(value) : trimOrNull(typeof value === "string" ? value : null);
  }

  return body;
}

export const POST = withPulpAuth(async (request, auth, { params }: { params: Promise<{ kind: string }> }) => {
  const { kind } = await params;
  const plugin = findPulpPluginIn(await getPulpPluginRegistry(auth), kind);
  if (!plugin) {
    return Response.json({ detail: `Unknown repository kind: ${kind}` }, { status: 400 });
  }

  const raw = (await readJsonBody(request)) as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) {
    return Response.json({ detail: "Repository name is required." }, { status: 400 });
  }

  const labels = parseLabels(raw.pulp_labels);
  if (labels === null) {
    return Response.json({ detail: "pulp_labels must be a JSON object with string values." }, { status: 400 });
  }

  const checkpointsProblem = retainCheckpointsProblem(raw.retain_checkpoints);
  if (checkpointsProblem) {
    return Response.json({ detail: checkpointsProblem }, { status: 400 });
  }

  const versionsProblem = retainRepoVersionsProblem(raw.retain_repo_versions);
  if (versionsProblem) {
    return Response.json({ detail: versionsProblem }, { status: 400 });
  }

  // Pulp rejects "" for a description ("may not be blank") but accepts null.
  const description = typeof raw.description === "string" && raw.description.trim() !== "" ? raw.description : null;

  const pulpBody = buildCreateBody(plugin, raw, name, labels, description);

  const createResult = await pulpFetch<TaskRefResponse>(plugin.repositoryPath, auth, {
    method: "POST",
    body: JSON.stringify(pulpBody),
  });

  if (!createResult.ok) {
    throw new PulpApiError(createResult.status, createResult.detail);
  }

  const created = createResult.data;

  // Dispatch-and-return: pulp_href is set only when Pulp answered synchronously, otherwise the
  // task href goes back to the UI to poll and resolve the created repository from.
  return Response.json({
    name,
    pulp_href: created.pulp_href ?? created.href ?? null,
    task: created.task ?? null,
  });
});

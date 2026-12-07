import { pulpFetch } from "@/lib/pulp";
import { findPluginForRepositoryHrefIn, type PulpPluginDescriptor } from "@/lib/pulp-plugins";
import { getPulpPluginRegistry } from "@/lib/pulp-plugin-registry";
import { PulpApiError, withPulpAuth } from "@/app/api/pulp/_helpers";
import type {
  PulpDebRepositoryDetail,
  PulpFileRepositoryDetail,
  PulpGenericRepositoryDetail,
  PulpRpmRepositoryDetail,
} from "@/services/pulp/types";
import { normalizePulpHrefToApiPath } from "../_server";

function strOrNull(row: Record<string, unknown>, key: string): string | null {
  const v = row[key];
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v;
  return null;
}

function numOrNull(row: Record<string, unknown>, key: string): number | null {
  const v = row[key];
  if (v === null || v === undefined) return null;
  if (typeof v === "number" && !Number.isNaN(v)) return v;
  return null;
}

function numOrZero(row: Record<string, unknown>, key: string): number {
  const v = row[key];
  if (typeof v === "number" && !Number.isNaN(v)) return v;
  return 0;
}

function boolOr(row: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = row[key];
  if (typeof v === "boolean") return v;
  return fallback;
}

function mapRpmDetail(row: Record<string, unknown>, pulpHref: string): PulpRpmRepositoryDetail {
  const name = strOrNull(row, "name") ?? "";
  const href = strOrNull(row, "pulp_href") ?? pulpHref;

  return {
    kind: "rpm",
    pulp_href: href,
    name,
    pulp_created: strOrNull(row, "pulp_created"),
    versions_href: strOrNull(row, "versions_href"),
    latest_version_href: strOrNull(row, "latest_version_href"),
    description: strOrNull(row, "description"),
    retain_repo_versions: numOrNull(row, "retain_repo_versions"),
    retain_checkpoints: numOrNull(row, "retain_checkpoints"),
    remote: strOrNull(row, "remote"),
    autopublish: boolOr(row, "autopublish", false),
    metadata_signing_service: strOrNull(row, "metadata_signing_service"),
    retain_package_versions: numOrZero(row, "retain_package_versions"),
    metadata_checksum_type: strOrNull(row, "metadata_checksum_type"),
    package_checksum_type: strOrNull(row, "package_checksum_type"),
    gpgcheck: numOrZero(row, "gpgcheck"),
    repo_gpgcheck: numOrZero(row, "repo_gpgcheck"),
    sqlite_metadata: boolOr(row, "sqlite_metadata", false),
  };
}

function mapDebDetail(row: Record<string, unknown>, pulpHref: string): PulpDebRepositoryDetail {
  const name = strOrNull(row, "name") ?? "";
  const href = strOrNull(row, "pulp_href") ?? pulpHref;

  return {
    kind: "deb",
    pulp_href: href,
    name,
    pulp_created: strOrNull(row, "pulp_created"),
    versions_href: strOrNull(row, "versions_href"),
    latest_version_href: strOrNull(row, "latest_version_href"),
    description: strOrNull(row, "description"),
    retain_repo_versions: numOrNull(row, "retain_repo_versions"),
    retain_checkpoints: numOrNull(row, "retain_checkpoints"),
    remote: strOrNull(row, "remote"),
    autopublish: boolOr(row, "autopublish", false),
    structured_repo: boolOr(row, "structured_repo", false),
  };
}

function mapFileDetail(row: Record<string, unknown>, pulpHref: string): PulpFileRepositoryDetail {
  const name = strOrNull(row, "name") ?? "";
  const href = strOrNull(row, "pulp_href") ?? pulpHref;

  return {
    kind: "file",
    pulp_href: href,
    name,
    pulp_created: strOrNull(row, "pulp_created"),
    versions_href: strOrNull(row, "versions_href"),
    latest_version_href: strOrNull(row, "latest_version_href"),
    description: strOrNull(row, "description"),
    retain_repo_versions: numOrNull(row, "retain_repo_versions"),
    retain_checkpoints: numOrNull(row, "retain_checkpoints"),
    remote: strOrNull(row, "remote"),
    autopublish: boolOr(row, "autopublish", false),
    manifest: strOrNull(row, "manifest"),
  };
}

/** The fields every repository shares, plus the plugin's editableRepoFields by name. */
function mapGenericDetail(
  row: Record<string, unknown>,
  pulpHref: string,
  plugin: PulpPluginDescriptor
): PulpGenericRepositoryDetail {
  const extra: Record<string, string | boolean | null> = {};
  for (const field of plugin.editableRepoFields ?? []) {
    extra[field.name] = field.type === "boolean" ? boolOr(row, field.name, false) : strOrNull(row, field.name);
  }

  return {
    kind: plugin.kind,
    pulp_href: strOrNull(row, "pulp_href") ?? pulpHref,
    name: strOrNull(row, "name") ?? "",
    pulp_created: strOrNull(row, "pulp_created"),
    versions_href: strOrNull(row, "versions_href"),
    latest_version_href: strOrNull(row, "latest_version_href"),
    description: strOrNull(row, "description"),
    retain_repo_versions: numOrNull(row, "retain_repo_versions"),
    retain_checkpoints: numOrNull(row, "retain_checkpoints"),
    remote: strOrNull(row, "remote"),
    extra,
  };
}

export const GET = withPulpAuth(async (request, auth) => {
  const url = new URL(request.url);
  const pulpHref = url.searchParams.get("pulp_href")?.trim();
  if (!pulpHref) {
    return Response.json({ detail: "pulp_href is required." }, { status: 400 });
  }

  const apiPath = normalizePulpHrefToApiPath(pulpHref, auth);
  const plugin = findPluginForRepositoryHrefIn(await getPulpPluginRegistry(auth), apiPath);
  if (!plugin) {
    return Response.json({ detail: "Invalid repository href." }, { status: 400 });
  }

  const detailResult = await pulpFetch<Record<string, unknown>>(apiPath, auth);

  if (!detailResult.ok) {
    throw new PulpApiError(detailResult.status, detailResult.detail);
  }

  const row = detailResult.data;

  if (plugin.kind === "rpm") {
    return Response.json(mapRpmDetail(row, pulpHref));
  }
  if (plugin.kind === "deb") {
    return Response.json(mapDebDetail(row, pulpHref));
  }
  if (plugin.kind === "file") {
    return Response.json(mapFileDetail(row, pulpHref));
  }

  return Response.json(mapGenericDetail(row, pulpHref, plugin));
});

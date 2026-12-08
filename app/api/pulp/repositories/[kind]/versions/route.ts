import { findPulpPluginIn } from "@/lib/pulp-plugins";
import { getPulpPluginRegistry } from "@/lib/pulp-plugin-registry";
import { withPulpAuth } from "@/app/api/pulp/_helpers";
import type { PulpRepositoryVersion } from "@/services/pulp/types";
import { mapPulpRepositoryVersion } from "../../repository-version-map";
import { normalizePulpHrefToApiPath, walkPulpList } from "../../_server";

function resolveVersionsListPath(
  apiPath: string,
  repositoryPath: string,
  label: string
): string | { error: string } {
  if (!apiPath.includes(repositoryPath)) {
    return { error: `Only ${label} repository hrefs are supported.` };
  }

  if (/\/versions\/\d+\/?$/.test(apiPath)) {
    return { error: "Use the repository href, not a single version href." };
  }

  if (apiPath.endsWith("/versions/") || apiPath.endsWith("/versions")) {
    return apiPath.endsWith("/") ? apiPath : `${apiPath}/`;
  }

  const base = apiPath.endsWith("/") ? apiPath : `${apiPath}/`;
  return `${base}versions/`;
}

export const GET = withPulpAuth(async (request, auth, { params }: { params: Promise<{ kind: string }> }) => {
  const { kind } = await params;
  const plugin = findPulpPluginIn(await getPulpPluginRegistry(auth), kind);
  if (!plugin) {
    return Response.json({ detail: `Unknown repository kind: ${kind}` }, { status: 400 });
  }

  const url = new URL(request.url);
  const pulpHref = url.searchParams.get("pulp_href")?.trim();
  if (!pulpHref) {
    return Response.json({ detail: "Query pulp_href is required." }, { status: 400 });
  }

  let decodedHref: string;
  try {
    decodedHref = decodeURIComponent(pulpHref);
  } catch {
    decodedHref = pulpHref;
  }

  const apiPath = normalizePulpHrefToApiPath(decodedHref, auth);
  const resolved = resolveVersionsListPath(apiPath, plugin.repositoryPath, plugin.label);
  if (typeof resolved !== "string") {
    return Response.json({ detail: resolved.error }, { status: 400 });
  }

  const rows = await walkPulpList<Record<string, unknown>>(resolved, auth);
  const allResults: PulpRepositoryVersion[] = rows.map(mapPulpRepositoryVersion);

  return Response.json({
    count: allResults.length,
    results: allResults,
  });
});

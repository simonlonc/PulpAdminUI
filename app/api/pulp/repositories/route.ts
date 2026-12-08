import { withPulpAuth } from "@/app/api/pulp/_helpers";
import type { PulpRepository } from "@/services/pulp/types";
import { walkPulpList } from "./_server";

type RepositoryRow = Pick<PulpRepository, "pulp_href" | "name" | "latest_version_href">;

/** Repositories of every plugin kind in one list (Pulp's generic /repositories/), following `next`
 * to the end so neither Pulp's page size nor a fixed limit caps it. The kind of each row is only in
 * its `pulp_href`, so callers map it back through the plugin registry. */
export const GET = withPulpAuth(async (_request, auth) => {
  const results = await walkPulpList<RepositoryRow>(
    "/repositories/?fields=pulp_href,name,latest_version_href&limit=1000",
    auth
  );

  return Response.json({ count: results.length, next: null, previous: null, results });
});

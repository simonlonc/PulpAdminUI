import { withPulpAuth } from "@/app/api/pulp/_helpers";
import type { PulpRemote } from "@/services/pulp/types";
import { walkPulpList } from "../repositories/_server";

type RemoteRow = Pick<PulpRemote, "pulp_href" | "name" | "url">;

/** Remotes of every plugin kind in one list (Pulp's generic /remotes/), following `next` to the
 * end so neither Pulp's page size nor a fixed limit caps it. The kind of each row is only in its
 * `pulp_href`, so callers map it back through the plugin registry. */
export const GET = withPulpAuth(async (_request, auth) => {
  const results = await walkPulpList<RemoteRow>(
    "/remotes/?fields=pulp_href,name,url&limit=1000",
    auth
  );

  return Response.json({ count: results.length, next: null, previous: null, results });
});

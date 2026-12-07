import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodePulpAuth } from "@/lib/pulp";

const { cookieState } = vi.hoisted(() => ({
  cookieState: { value: undefined as string | undefined },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.value === undefined ? undefined : { name, value: cookieState.value },
    delete: () => {
      cookieState.value = undefined;
    },
    set: () => {},
  }),
}));

// The curated families plus a derived-only one (ansible), carrying the editableRepoFields the
// deriver would give it. Derivation itself is exercised by lib/pulp-plugin-derive.test.ts.
vi.mock("@/lib/pulp-plugin-registry", async () => {
  const { PULP_PLUGINS } = await import("@/lib/pulp-plugins");
  const ansible = {
    ...PULP_PLUGINS.find((plugin) => plugin.kind === "maven")!,
    kind: "ansible",
    label: "Ansible",
    repositoryPath: "/repositories/ansible/ansible/",
    remotePath: "/remotes/ansible/collection/",
    extraRepoFields: ["gpgkey", "last_synced_metadata_time", "private"],
    editableRepoFields: [
      { name: "gpgkey", type: "string", label: "Gpgkey" },
      { name: "private", type: "boolean", label: "Private" },
    ],
  };
  return { getPulpPluginRegistry: vi.fn(async () => [...PULP_PLUGINS, ansible]) };
});

import { GET } from "@/app/api/pulp/repositories/detail/route";

const MAVEN_HREF = "/pulp/api/v3/repositories/maven/maven/0001/";
const ANSIBLE_HREF = "/pulp/api/v3/repositories/ansible/ansible/0002/";
const RPM_HREF = "/pulp/api/v3/repositories/rpm/rpm/0003/";
const DEB_HREF = "/pulp/api/v3/repositories/deb/apt/0005/";

const commonRow = {
  name: "repo",
  pulp_created: "2026-12-07T00:00:00Z",
  versions_href: "/versions/",
  latest_version_href: "/versions/0/",
  description: "about",
  retain_repo_versions: 3,
  retain_checkpoints: null,
  remote: null,
};

function detail(href: string) {
  return GET(new Request(`http://pulp.test/api/pulp/repositories/detail?pulp_href=${encodeURIComponent(href)}`), undefined);
}

describe("GET /api/pulp/repositories/detail", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    vi.stubEnv("PULP_SESSION_SECRET", "test-secret-do-not-use-in-production");
    vi.stubEnv("PULP_BASE_URL", "http://pulp.test/pulp/api/v3");
    cookieState.value = encodePulpAuth({ username: "admin", password: "admin" });
    fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      return new Response(
        JSON.stringify({ ...commonRow, pulp_href: new URL(url).pathname, gpgkey: "KEY", private: true }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns a maven repository with the common fields", async () => {
    const response = await detail(MAVEN_HREF);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      kind: "maven",
      pulp_href: MAVEN_HREF,
      ...commonRow,
      extra: {},
    });
  });

  it("returns an ansible repository with its editable extra fields", async () => {
    const response = await detail(ANSIBLE_HREF);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.kind).toBe("ansible");
    expect(body.extra).toEqual({ gpgkey: "KEY", private: true });
  });

  it("still returns the full rpm shape for an rpm repository", async () => {
    const response = await detail(RPM_HREF);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.kind).toBe("rpm");
    expect(body).toHaveProperty("sqlite_metadata");
    expect(body).not.toHaveProperty("extra");
  });

  it("returns the created date and version links for a deb repository", async () => {
    const response = await detail(DEB_HREF);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.kind).toBe("deb");
    expect(body.pulp_created).toBe(commonRow.pulp_created);
    expect(body.versions_href).toBe(commonRow.versions_href);
    expect(body.latest_version_href).toBe(commonRow.latest_version_href);
  });

  it("answers 400 for an href that matches no repository type, without calling Pulp", async () => {
    const response = await detail("/pulp/api/v3/remotes/rpm/rpm/0004/");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ detail: "Invalid repository href." });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

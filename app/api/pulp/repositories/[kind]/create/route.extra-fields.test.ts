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

// A derived-only family (ansible) with the editableRepoFields the deriver would give it, next to
// the curated ones. Derivation itself is exercised by lib/pulp-plugin-derive.test.ts.
vi.mock("@/lib/pulp-plugin-registry", async () => {
  const { PULP_PLUGINS } = await import("@/lib/pulp-plugins");
  const ansible = {
    ...PULP_PLUGINS.find((plugin) => plugin.kind === "maven")!,
    kind: "ansible",
    repositoryPath: "/repositories/ansible/ansible/",
    // As derived from the live spec: every non-common field, including the ones the switch in
    // buildCreateBody has no case for.
    extraRepoFields: ["gpgkey", "last_synced_metadata_time", "private"],
    editableRepoFields: [
      { name: "gpgkey", type: "string", label: "Gpgkey" },
      { name: "private", type: "boolean", label: "Private" },
    ],
  };
  return { getPulpPluginRegistry: vi.fn(async () => [...PULP_PLUGINS, ansible]) };
});

import { POST } from "@/app/api/pulp/repositories/[kind]/create/route";

describe("POST /api/pulp/repositories/[kind]/create editableRepoFields", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    vi.stubEnv("PULP_SESSION_SECRET", "test-secret-do-not-use-in-production");
    vi.stubEnv("PULP_BASE_URL", "http://pulp.test/pulp/api/v3");
    cookieState.value = encodePulpAuth({ username: "admin", password: "admin" });
    fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ task: "/pulp/api/v3/tasks/t/" }), { status: 202 })
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function create(body: Record<string, unknown>) {
    return POST(
      new Request("http://pulp.test/api/pulp/repositories/ansible/create", {
        method: "POST",
        body: JSON.stringify({ name: "repo", ...body }),
      }),
      { params: Promise.resolve({ kind: "ansible" }) }
    );
  }

  function sentBody(): Record<string, unknown> {
    const call = fetchMock.mock.calls.findLast(([, init]) => (init as RequestInit | undefined)?.method === "POST");
    if (!call) throw new Error("no POST reached Pulp");
    return JSON.parse(String((call[1] as RequestInit).body));
  }

  it("sends the extra fields the form names, coerced by type", async () => {
    const response = await create({ extra: { private: true, gpgkey: "  KEY  " } });

    expect(response.status).toBe(200);
    expect(sentBody()).toMatchObject({ name: "repo", private: true, gpgkey: "KEY" });
  });

  it("leaves out an extra field the body does not name", async () => {
    await create({ extra: { private: true } });

    const body = sentBody();
    expect(body.private).toBe(true);
    expect(body).not.toHaveProperty("gpgkey");
  });

  it("leaves out anything not in editableRepoFields", async () => {
    await create({ extra: { last_synced_metadata_time: "2026-01-01T00:00:00Z", bogus: 1 } });

    const body = sentBody();
    expect(body).not.toHaveProperty("last_synced_metadata_time");
    expect(body).not.toHaveProperty("bogus");
  });

  it("sends none of the extra fields when the body has no extra", async () => {
    await create({});

    const body = sentBody();
    expect(body).not.toHaveProperty("gpgkey");
    expect(body).not.toHaveProperty("private");
    expect(body).not.toHaveProperty("last_synced_metadata_time");
  });
});

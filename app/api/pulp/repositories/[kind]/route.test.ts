import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodePulpAuth } from "@/lib/pulp";

const { cookieState, deleteCookieMock } = vi.hoisted(() => ({
  cookieState: { value: undefined as string | undefined },
  deleteCookieMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.value === undefined ? undefined : { name, value: cookieState.value },
    delete: (name: string) => {
      deleteCookieMock(name);
      cookieState.value = undefined;
    },
    set: () => {},
  }),
}));

import { GET, PATCH } from "@/app/api/pulp/repositories/[kind]/route";

function paramsFor(kind: string) {
  return { params: Promise.resolve({ kind }) };
}

// getPulpPluginRegistry (lib/pulp-plugin-registry.ts) fetches /docs/api.json and falls back,
// uncached, to the curated PULP_PLUGINS on a non-ok response -- see that module's comments.
// Failing that request on every test keeps the fallback (with its known "rpm" family) in play
// without needing a real OpenAPI document, and, since the fallback path is never cached, avoids
// module-level cross-test cache state entirely.
function fetchImpl(listResponse: () => Response) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/docs/api.json")) {
      return new Response("", { status: 500 });
    }
    return listResponse();
  });
}

describe("GET /api/pulp/repositories/[kind]", () => {
  let fetchMock: ReturnType<typeof fetchImpl>;

  beforeEach(() => {
    vi.stubEnv("PULP_SESSION_SECRET", "test-secret-do-not-use-in-production");
    vi.stubEnv("PULP_BASE_URL", "http://pulp.test/pulp/api/v3");
    cookieState.value = encodePulpAuth({ username: "admin", password: "admin" });
    deleteCookieMock.mockClear();
    fetchMock = fetchImpl(
      () => new Response(JSON.stringify({ count: 0, next: null, previous: null, results: [] }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function lastListCallUrl(): URL {
    const call = fetchMock.mock.calls.find(([input]) => {
      const url = String(input instanceof Request ? input.url : input);
      return url.includes("/repositories/rpm/rpm/");
    });
    if (!call) throw new Error("no call to the repository list endpoint");
    return new URL(String(call[0] instanceof Request ? call[0].url : call[0]));
  }

  it("defaults limit to 200 and offset to 0, dropping an unlisted param", async () => {
    const request = new Request("http://pulp.test/api/pulp/repositories/rpm?arbitrary=1");

    await GET(request, paramsFor("rpm"));

    const calledUrl = lastListCallUrl();
    expect(calledUrl.searchParams.get("limit")).toBe("200");
    expect(calledUrl.searchParams.get("offset")).toBe("0");
    expect(calledUrl.searchParams.has("arbitrary")).toBe(false);
  });

  it("forwards limit, offset and the remote extra param", async () => {
    const request = new Request(
      "http://pulp.test/api/pulp/repositories/rpm?limit=10&offset=20&remote=/remotes/rpm/rpm/abc/"
    );

    await GET(request, paramsFor("rpm"));

    const calledUrl = lastListCallUrl();
    expect(calledUrl.searchParams.get("limit")).toBe("10");
    expect(calledUrl.searchParams.get("offset")).toBe("20");
    expect(calledUrl.searchParams.get("remote")).toBe("/remotes/rpm/rpm/abc/");
  });

  it("returns 400 for an unknown repository kind without calling the list endpoint", async () => {
    const request = new Request("http://pulp.test/api/pulp/repositories/bogus");

    const response = await GET(request, paramsFor("bogus"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ detail: "Unknown repository kind: bogus" });
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input instanceof Request ? input.url : input).includes("/repositories/")
      )
    ).toBe(false);
  });

  it("surfaces a field-keyed Pulp 400 body from the list endpoint as a readable detail", async () => {
    fetchMock = fetchImpl(() => new Response(JSON.stringify({ name: ["Invalid filter."] }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(new Request("http://pulp.test/api/pulp/repositories/rpm"), paramsFor("rpm"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ detail: "name: Invalid filter." });
  });

  it("keeps the auth cookie when the list endpoint returns 403", async () => {
    fetchMock = fetchImpl(() => new Response(JSON.stringify({ detail: "Forbidden." }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(new Request("http://pulp.test/api/pulp/repositories/rpm"), paramsFor("rpm"));

    expect(response.status).toBe(403);
    expect(deleteCookieMock).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/pulp/repositories/[kind] retain_checkpoints", () => {
  const href = "/pulp/api/v3/repositories/rpm/rpm/abc/";
  let fetchMock: ReturnType<typeof fetchImpl>;

  beforeEach(() => {
    vi.stubEnv("PULP_SESSION_SECRET", "test-secret-do-not-use-in-production");
    vi.stubEnv("PULP_BASE_URL", "http://pulp.test/pulp/api/v3");
    cookieState.value = encodePulpAuth({ username: "admin", password: "admin" });
    fetchMock = fetchImpl(() => new Response(JSON.stringify({ task: "/pulp/api/v3/tasks/t/" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function patch(extra: Record<string, unknown>) {
    return PATCH(
      new Request("http://pulp.test/api/pulp/repositories/rpm", {
        method: "PATCH",
        body: JSON.stringify({ pulp_href: href, name: "repo", ...extra }),
      }),
      paramsFor("rpm")
    );
  }

  function sentBody(): Record<string, unknown> {
    const call = fetchMock.mock.calls.findLast(([, init]) => (init as RequestInit | undefined)?.method === "PATCH");
    if (!call) throw new Error("no PATCH reached Pulp");
    return JSON.parse(String((call[1] as RequestInit).body));
  }

  it("sends a stored retain_checkpoints value to Pulp", async () => {
    const response = await patch({ retain_checkpoints: 3 });

    expect(response.status).toBe(200);
    expect(sentBody().retain_checkpoints).toBe(3);
  });

  it("sends null when it is blank or absent, which clears it", async () => {
    await patch({ retain_checkpoints: null });
    expect(sentBody().retain_checkpoints).toBeNull();
    await patch({});
    expect(sentBody().retain_checkpoints).toBeNull();
  });

  it("rejects 0, a fraction and a string with a 400 and never calls Pulp", async () => {
    for (const bad of [0, -2, 1.5, "3"]) {
      fetchMock.mockClear();
      const response = await patch({ retain_checkpoints: bad });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        detail: "Retain checkpoints must be a whole number of at least 1.",
      });
      expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")).toBe(
        false
      );
    }
  });

  it("sends a null description when it is cleared, since Pulp rejects an empty string", async () => {
    for (const description of ["", null, undefined]) {
      await patch({ description });
      expect(sentBody().description).toBeNull();
    }
  });

  it("rejects a retain_repo_versions that is a fraction, too large or below 1, and keeps blank as null", async () => {
    for (const bad of [1.5, 1e56, 0, "3"]) {
      fetchMock.mockClear();
      const response = await patch({ retain_repo_versions: bad });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        detail: "Retain repo versions must be a whole number of at least 1.",
      });
      expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")).toBe(
        false
      );
    }
    await patch({ retain_repo_versions: null });
    expect(sentBody().retain_repo_versions).toBeNull();
    await patch({ retain_repo_versions: 2 });
    expect(sentBody().retain_repo_versions).toBe(2);
  });
});

describe("PATCH /api/pulp/repositories/[kind] deb fields", () => {
  const href = "/pulp/api/v3/repositories/deb/apt/abc/";
  let fetchMock: ReturnType<typeof fetchImpl>;

  beforeEach(() => {
    vi.stubEnv("PULP_SESSION_SECRET", "test-secret-do-not-use-in-production");
    vi.stubEnv("PULP_BASE_URL", "http://pulp.test/pulp/api/v3");
    cookieState.value = encodePulpAuth({ username: "admin", password: "admin" });
    fetchMock = fetchImpl(() => new Response(JSON.stringify({ task: "/pulp/api/v3/tasks/t/" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  // pulp_deb's AptRepository has autopublish and no structured_repo (structured is a publication
  // option); Pulp answers 400 "Unexpected field" to a PATCH that carries it.
  it("sends autopublish and never structured_repo", async () => {
    await PATCH(
      new Request("http://pulp.test/api/pulp/repositories/deb", {
        method: "PATCH",
        body: JSON.stringify({ pulp_href: href, name: "repo", autopublish: true, structured_repo: true }),
      }),
      paramsFor("deb")
    );

    const call = fetchMock.mock.calls.findLast(([, init]) => (init as RequestInit | undefined)?.method === "PATCH");
    const body = JSON.parse(String((call![1] as RequestInit).body));
    expect(body.autopublish).toBe(true);
    expect(body).not.toHaveProperty("structured_repo");
  });
});

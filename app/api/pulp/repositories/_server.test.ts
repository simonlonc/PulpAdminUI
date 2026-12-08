import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildUpstreamListParams,
  extractNextApiPath,
  normalizePulpHrefToApiPath,
  toPulpHrefPath,
  walkPulpList,
} from "@/app/api/pulp/repositories/_server";
import { PulpApiError } from "@/app/api/pulp/_helpers";
import type { PulpAuth } from "@/lib/pulp";

describe("buildUpstreamListParams", () => {
  it("defaults limit and offset when absent", () => {
    const params = buildUpstreamListParams(new URLSearchParams());
    expect(params.get("limit")).toBe("200");
    expect(params.get("offset")).toBe("0");
  });

  it("forwards limit and offset when present", () => {
    const params = buildUpstreamListParams(new URLSearchParams({ limit: "10", offset: "20" }));
    expect(params.get("limit")).toBe("10");
    expect(params.get("offset")).toBe("20");
  });

  it("forwards every allowlisted list param", () => {
    const params = buildUpstreamListParams(
      new URLSearchParams({
        ordering: "-pulp_created",
        name__icontains: "epel",
        pulp_label_select: "env=prod",
        q: "name=rpm",
      })
    );
    expect(params.get("ordering")).toBe("-pulp_created");
    expect(params.get("name__icontains")).toBe("epel");
    expect(params.get("pulp_label_select")).toBe("env=prod");
    expect(params.get("q")).toBe("name=rpm");
  });

  it("falls back to the default limit/offset when their values are not non-negative integers (F-6)", () => {
    // Repro: ?limit=abc&offset=../../x previously forwarded both values unchanged.
    const params = buildUpstreamListParams(new URLSearchParams({ limit: "abc", offset: "../../x" }));
    expect(params.get("limit")).toBe("200");
    expect(params.get("offset")).toBe("0");
  });

  it("drops a param that is not on the allowlist instead of forwarding it", () => {
    const params = buildUpstreamListParams(new URLSearchParams({ arbitrary_field: "1" }));
    expect(params.has("arbitrary_field")).toBe(false);
    expect([...params.keys()]).toEqual(["limit", "offset"]);
  });

  it("forwards an extra allowed param only when passed in for that call", () => {
    const withoutExtra = buildUpstreamListParams(new URLSearchParams({ state: "failed" }));
    expect(withoutExtra.has("state")).toBe(false);

    const withExtra = buildUpstreamListParams(new URLSearchParams({ state: "failed" }), ["state"]);
    expect(withExtra.get("state")).toBe("failed");
  });
});

describe("with PULP_BASE_URL stubbed", () => {
  const auth: PulpAuth = { username: "u", password: "p" };

  beforeEach(() => {
    vi.stubEnv("PULP_BASE_URL", "http://localhost:8080/pulp/api/v3");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("normalizePulpHrefToApiPath", () => {
    it("strips the Pulp base path from a full URL", () => {
      expect(
        normalizePulpHrefToApiPath("http://localhost:8080/pulp/api/v3/repositories/rpm/rpm/abc/", auth)
      ).toBe("/repositories/rpm/rpm/abc/");
    });

    it("strips the Pulp base path regardless of the URL's host", () => {
      expect(
        normalizePulpHrefToApiPath("https://other-host:1234/pulp/api/v3/repositories/y/", auth)
      ).toBe("/repositories/y/");
    });

    it("leaves a relative path already stripped of the base path unchanged", () => {
      expect(normalizePulpHrefToApiPath("/repositories/rpm/rpm/abc/", auth)).toBe(
        "/repositories/rpm/rpm/abc/"
      );
    });

    it("adds a leading slash to a relative path missing one before comparing", () => {
      expect(normalizePulpHrefToApiPath("pulp/api/v3/repositories/x/", auth)).toBe("/repositories/x/");
    });

    it("leaves a path with a different prefix unchanged", () => {
      expect(normalizePulpHrefToApiPath("/other/api/x/", auth)).toBe("/other/api/x/");
    });

    it("returns a single slash for the bare base path", () => {
      expect(normalizePulpHrefToApiPath("/pulp/api/v3", auth)).toBe("/");
    });

    it("resolves parent-directory segments in a relative href before the base path check", () => {
      expect(
        normalizePulpHrefToApiPath("/repositories/../../../../pulp/api/v3/status/", auth)
      ).toBe("/status/");
    });

    it("keeps the query string when normalizing a relative path", () => {
      expect(normalizePulpHrefToApiPath("/repositories/x/?limit=1&offset=0", auth)).toBe(
        "/repositories/x/?limit=1&offset=0"
      );
    });

    it("resolves dot segments in an absolute http(s) URL", () => {
      expect(
        normalizePulpHrefToApiPath("http://localhost:8080/pulp/api/v3/repositories/rpm/rpm/../../x/", auth)
      ).toBe("/repositories/x/");
    });

    it("F-1: never throws for an absolute href with a malformed authority", () => {
      expect(() => normalizePulpHrefToApiPath("http://h:8080;/repositories/", auth)).not.toThrow();
      expect(() => normalizePulpHrefToApiPath("http://[/repositories/", auth)).not.toThrow();
      expect(() => normalizePulpHrefToApiPath("https://%%/repositories/", auth)).not.toThrow();
    });
  });

  describe("toPulpHrefPath", () => {
    it("leaves a path already carrying the base path unchanged", () => {
      expect(toPulpHrefPath("/pulp/api/v3/repositories/x/", auth)).toBe("/pulp/api/v3/repositories/x/");
    });

    it("prefixes a relative path with the base path", () => {
      expect(toPulpHrefPath("/repositories/x/", auth)).toBe("/pulp/api/v3/repositories/x/");
      expect(toPulpHrefPath("repositories/x/", auth)).toBe("/pulp/api/v3/repositories/x/");
    });

    it("reduces a full URL to the base-prefixed path", () => {
      expect(toPulpHrefPath("http://localhost:8080/pulp/api/v3/repositories/x/", auth)).toBe(
        "/pulp/api/v3/repositories/x/"
      );
    });

    it("collapses dot-segments in a relative path, the same way normalizePulpHrefToApiPath does (F-7)", () => {
      expect(toPulpHrefPath("/repositories/../../signing-services/", auth)).toBe(
        "/pulp/api/v3/signing-services/"
      );
    });

    it("F-1: never throws for an absolute href with a malformed authority", () => {
      expect(() => toPulpHrefPath("http://h:8080;/repositories/", auth)).not.toThrow();
      expect(() => toPulpHrefPath("http://[/repositories/", auth)).not.toThrow();
      expect(() => toPulpHrefPath("https://%%/repositories/", auth)).not.toThrow();
    });
  });

  describe("extractNextApiPath", () => {
    it("returns null for a null next value", () => {
      expect(extractNextApiPath(null, auth)).toBeNull();
    });

    it("strips the base path from a plain absolute next URL", () => {
      expect(
        extractNextApiPath("http://localhost:8080/pulp/api/v3/repositories/rpm/rpm/?offset=10&limit=10", auth)
      ).toBe("/repositories/rpm/rpm/?offset=10&limit=10");
    });

    it("reads the URL out of an href=\"...\" wrapped value", () => {
      expect(
        extractNextApiPath('<a href="http://localhost:8080/pulp/api/v3/tasks/?offset=20">next</a>', auth)
      ).toBe("/tasks/?offset=20");
    });

    it("handles a value that is already a relative path", () => {
      expect(extractNextApiPath("/pulp/api/v3/repositories/?offset=10", auth)).toBe(
        "/repositories/?offset=10"
      );
    });

    it("F-1: never throws for an absolute href with a malformed authority", () => {
      expect(() => extractNextApiPath("http://h:8080;/repositories/", auth)).not.toThrow();
      expect(() => extractNextApiPath("http://[/repositories/", auth)).not.toThrow();
      expect(() => extractNextApiPath("https://%%/repositories/", auth)).not.toThrow();
    });
  });

  describe("walkPulpList", () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    function requestedUrl(call: number): URL {
      const [input] = fetchMock.mock.calls[call] as [RequestInfo | URL];
      return new URL(String(input instanceof Request ? input.url : input));
    }

    it("concatenates every page and requests the path derived from the previous page's next", async () => {
      fetchMock
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              count: 2,
              next: "http://localhost:8080/pulp/api/v3/things/?offset=1&limit=1",
              previous: null,
              results: [{ n: 1 }],
            }),
            { status: 200 }
          )
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ count: 2, next: null, previous: "x", results: [{ n: 2 }] }), {
            status: 200,
          })
        );

      await expect(walkPulpList("/things/?limit=1", auth)).resolves.toEqual([{ n: 1 }, { n: 2 }]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(requestedUrl(1).pathname).toBe("/pulp/api/v3/things/");
      expect(requestedUrl(1).searchParams.get("offset")).toBe("1");
    });

    it("rejects with a 502 PulpApiError when a page body is not a results list", async () => {
      fetchMock.mockResolvedValueOnce(new Response("42", { status: 200 }));

      const error = await walkPulpList("/things/", auth).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PulpApiError);
      expect((error as PulpApiError).status).toBe(502);
      expect((error as PulpApiError).message).toBe("Pulp returned a response body with no results list.");
    });

    it("rejects with a PulpApiError carrying Pulp's status for a failed page", async () => {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Not allowed." }), { status: 403 })
      );

      const error = await walkPulpList("/things/", auth).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PulpApiError);
      expect((error as PulpApiError).status).toBe(403);
      expect((error as PulpApiError).detail).toBe("Not allowed.");
    });
  });

  describe("with auth.baseUrl set", () => {
    const authWithBaseUrl: PulpAuth = {
      username: "u",
      password: "p",
      baseUrl: "http://other.test/pulp/other/v3",
    };

    it("normalizePulpHrefToApiPath uses auth.baseUrl instead of env", () => {
      expect(
        normalizePulpHrefToApiPath("http://other.test/pulp/other/v3/repositories/rpm/rpm/abc/", authWithBaseUrl)
      ).toBe("/repositories/rpm/rpm/abc/");
    });

    it("toPulpHrefPath uses auth.baseUrl instead of env", () => {
      expect(toPulpHrefPath("/repositories/x/", authWithBaseUrl)).toBe(
        "/pulp/other/v3/repositories/x/"
      );
    });

    it("extractNextApiPath uses auth.baseUrl instead of env", () => {
      expect(
        extractNextApiPath("http://other.test/pulp/other/v3/repositories/?offset=10", authWithBaseUrl)
      ).toBe("/repositories/?offset=10");
    });
  });
});

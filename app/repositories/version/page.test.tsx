// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RepositoryVersionPage from "@/app/repositories/version/page";
import { PulpPluginsProvider } from "@/components/pulp/plugins-context";
import { PULP_PLUGINS, type PulpPluginDescriptor } from "@/lib/pulp-plugins";

const { setErrorMock, listPluginsMock, getRepositoryVersionMock, nav } = vi.hoisted(() => ({
  setErrorMock: vi.fn(),
  listPluginsMock: vi.fn(),
  getRepositoryVersionMock: vi.fn(),
  nav: { search: "" },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/components/pulp/admin-shell", () => ({
  AdminShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/pulp/auth-context", () => ({
  usePulpAuthContext: () => ({
    sessionUser: "admin",
    isLoading: false,
    isCheckingSession: false,
    hasSession: true,
    error: null,
    setError: setErrorMock,
    logout: vi.fn(),
  }),
}));
vi.mock("@/components/pulp/use-require-auth", () => ({ useRequireAuth: () => false }));
vi.mock("@/services/pulp/plugin-service", () => ({
  pulpPluginService: { list: listPluginsMock },
}));
vi.mock("@/services/pulp/repository-management-service", () => ({
  pulpRepositoryManagementService: { getRepositoryVersion: getRepositoryVersionMock },
}));

const rpm = PULP_PLUGINS.find((p) => p.kind === "rpm") as PulpPluginDescriptor;
const ANSIBLE: PulpPluginDescriptor = {
  ...rpm,
  kind: "ansible",
  label: "Ansible",
  repositoryPath: "/repositories/ansible/ansible/",
  remotePath: "/remotes/ansible/ansible/",
  publicationPath: null,
  distributionPath: "/distributions/ansible/ansible/",
};
const ANSIBLE_REPO_HREF = "/pulp/api/v3/repositories/ansible/ansible/0190-aaaa/";
const ANSIBLE_VERSION_HREF = `${ANSIBLE_REPO_HREF}versions/2/`;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  getRepositoryVersionMock.mockResolvedValue({
    pulp_href: ANSIBLE_VERSION_HREF,
    pulp_created: "2026-12-07T00:00:00Z",
    number: 2,
    repository: ANSIBLE_REPO_HREF,
    base_version: null,
    content_summary: { added: {}, removed: {}, present: {} },
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("repository version page plugin resolution", () => {
  it("waits for the registry before fetching a type outside the compiled-in seed", async () => {
    const registry = deferred<readonly PulpPluginDescriptor[]>();
    listPluginsMock.mockReturnValue(registry.promise);
    nav.search = `kind=ansible&pulp_href=${encodeURIComponent(ANSIBLE_VERSION_HREF)}`;

    render(
      <PulpPluginsProvider>
        <RepositoryVersionPage />
      </PulpPluginsProvider>
    );

    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(getRepositoryVersionMock).not.toHaveBeenCalled();

    await act(async () => {
      registry.resolve([...PULP_PLUGINS, ANSIBLE]);
    });

    expect(getRepositoryVersionMock).toHaveBeenCalledTimes(1);
    expect(getRepositoryVersionMock).toHaveBeenCalledWith("ansible", ANSIBLE_VERSION_HREF);
    expect(screen.getByText("Ansible repository version")).toBeTruthy();
  });
});

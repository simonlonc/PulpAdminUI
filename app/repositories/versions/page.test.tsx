// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RepositoryVersionsPage from "@/app/repositories/versions/page";
import { PulpPluginsProvider } from "@/components/pulp/plugins-context";
import { PULP_PLUGINS, type PulpPluginDescriptor } from "@/lib/pulp-plugins";

const { setErrorMock, listPluginsMock, listRepositoryVersionsMock, nav } = vi.hoisted(() => ({
  setErrorMock: vi.fn(),
  listPluginsMock: vi.fn(),
  listRepositoryVersionsMock: vi.fn(),
  nav: { search: "" },
}));

vi.mock("next/navigation", () => ({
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
vi.mock("@/components/pulp/repository-modify-modal", () => ({ RepositoryModifyModal: () => null }));
vi.mock("@/services/pulp/plugin-service", () => ({
  pulpPluginService: { list: listPluginsMock },
}));
vi.mock("@/services/pulp/repository-management-service", () => ({
  pulpRepositoryManagementService: { listRepositoryVersions: listRepositoryVersionsMock },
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
const ANSIBLE_HREF = "/pulp/api/v3/repositories/ansible/ansible/0190-aaaa/";
const RPM_HREF = "/pulp/api/v3/repositories/rpm/rpm/0190-bbbb/";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPage() {
  return render(
    <PulpPluginsProvider>
      <RepositoryVersionsPage />
    </PulpPluginsProvider>
  );
}

beforeEach(() => {
  listRepositoryVersionsMock.mockResolvedValue({ count: 0, results: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("repository versions page plugin resolution", () => {
  it("waits for the registry before fetching a type outside the compiled-in seed", async () => {
    const registry = deferred<readonly PulpPluginDescriptor[]>();
    listPluginsMock.mockReturnValue(registry.promise);
    nav.search = `kind=ansible&pulp_href=${encodeURIComponent(ANSIBLE_HREF)}`;

    renderPage();

    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(listRepositoryVersionsMock).not.toHaveBeenCalled();

    await act(async () => {
      registry.resolve([...PULP_PLUGINS, ANSIBLE]);
    });

    expect(listRepositoryVersionsMock).toHaveBeenCalledTimes(1);
    expect(listRepositoryVersionsMock).toHaveBeenCalledWith("ansible", ANSIBLE_HREF);
    expect(screen.getByText("Ansible repository versions")).toBeTruthy();
  });

  it("reports an unknown repository type once the registry answers without it", async () => {
    listPluginsMock.mockResolvedValue(PULP_PLUGINS);
    nav.search = `kind=ansible&pulp_href=${encodeURIComponent(ANSIBLE_HREF)}`;

    renderPage();

    expect(await screen.findByText(/Unknown repository type/)).toBeTruthy();
    expect(screen.getByText("Repository versions")).toBeTruthy();
    expect(listRepositoryVersionsMock).not.toHaveBeenCalled();
  });

  it("reports an unknown repository type when the registry fails", async () => {
    listPluginsMock.mockRejectedValue(new Error("registry down"));
    nav.search = `kind=ansible&pulp_href=${encodeURIComponent(ANSIBLE_HREF)}`;

    renderPage();

    expect(await screen.findByText(/Unknown repository type/)).toBeTruthy();
    expect(listRepositoryVersionsMock).not.toHaveBeenCalled();
  });

  it("resolves a compiled-in type from the href without waiting for the registry", async () => {
    listPluginsMock.mockReturnValue(new Promise(() => {}));
    nav.search = `pulp_href=${encodeURIComponent(RPM_HREF)}`;

    renderPage();

    expect(await screen.findByText("RPM repository versions")).toBeTruthy();
    expect(listRepositoryVersionsMock).toHaveBeenCalledTimes(1);
    expect(listRepositoryVersionsMock).toHaveBeenCalledWith("rpm", RPM_HREF);
  });
});

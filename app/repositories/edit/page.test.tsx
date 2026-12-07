// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RepositoriesEditPage from "@/app/repositories/edit/page";
import { PULP_PLUGINS } from "@/lib/pulp-plugins";
import type { PulpRepositoryDetail } from "@/services/pulp/types";

const { setErrorMock, ensurePermissionsMock, getRepositoryDetailMock, nav } = vi.hoisted(() => ({
  setErrorMock: vi.fn(),
  ensurePermissionsMock: vi.fn(),
  getRepositoryDetailMock: vi.fn(),
  nav: { search: "" },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/components/pulp/admin-shell", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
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
vi.mock("@/components/pulp/plugins-context", () => ({
  usePulpPluginsContext: () => ({
    plugins: PULP_PLUGINS,
    findPlugin: (kind: string) => PULP_PLUGINS.find((p) => p.kind === kind) ?? null,
  }),
}));
vi.mock("@/components/pulp/use-require-auth", () => ({ useRequireAuth: () => false }));
vi.mock("@/components/pulp/use-pulp-object-permissions", () => ({
  usePulpObjectPermissions: () => ({ ensure: ensurePermissionsMock, can: () => true }),
}));
vi.mock("@/components/pulp/repository-edit-rpm-form", () => ({ RepositoryEditRpmForm: () => null }));
vi.mock("@/components/pulp/repository-edit-deb-form", () => ({ RepositoryEditDebForm: () => null }));
vi.mock("@/components/pulp/repository-edit-file-form", () => ({ RepositoryEditFileForm: () => null }));
vi.mock("@/components/pulp/repository-edit-generic-form", () => ({
  RepositoryEditGenericForm: () => null,
}));
vi.mock("@/services/pulp/remote-service", () => ({
  pulpRemoteService: { list: vi.fn(async () => ({ count: 0, results: [] })) },
}));
vi.mock("@/services/pulp/repository-management-service", () => ({
  pulpRepositoryManagementService: { getRepositoryDetail: getRepositoryDetailMock },
}));

const VERSIONS_HREF = "/pulp/api/v3/repositories/versions-list/";
const LATEST_HREF = "/pulp/api/v3/repositories/versions-list/3/";
const CREATED = "2026-12-07T00:00:00Z";

const common = {
  name: "repo",
  pulp_created: CREATED,
  versions_href: VERSIONS_HREF,
  latest_version_href: LATEST_HREF,
  description: null,
  retain_repo_versions: null,
  retain_checkpoints: null,
  remote: null,
};

const REPOSITORIES: Record<string, { href: string; detail: PulpRepositoryDetail }> = {
  rpm: {
    href: "/pulp/api/v3/repositories/rpm/rpm/0001/",
    detail: {
      ...common,
      kind: "rpm",
      pulp_href: "/pulp/api/v3/repositories/rpm/rpm/0001/",
      autopublish: false,
      metadata_signing_service: null,
      retain_package_versions: 0,
      metadata_checksum_type: null,
      package_checksum_type: null,
      gpgcheck: 0,
      repo_gpgcheck: 0,
      sqlite_metadata: false,
    },
  },
  deb: {
    href: "/pulp/api/v3/repositories/deb/apt/0002/",
    detail: {
      ...common,
      kind: "deb",
      pulp_href: "/pulp/api/v3/repositories/deb/apt/0002/",
      autopublish: false,
      structured_repo: false,
    },
  },
  file: {
    href: "/pulp/api/v3/repositories/file/file/0003/",
    detail: {
      ...common,
      kind: "file",
      pulp_href: "/pulp/api/v3/repositories/file/file/0003/",
      autopublish: false,
      manifest: null,
    },
  },
  maven: {
    href: "/pulp/api/v3/repositories/maven/maven/0004/",
    detail: {
      ...common,
      kind: "maven",
      pulp_href: "/pulp/api/v3/repositories/maven/maven/0004/",
      extra: {},
    },
  },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("repository edit page read-only details", () => {
  beforeEach(() => {
    getRepositoryDetailMock.mockReset();
  });

  it.each(Object.keys(REPOSITORIES))(
    "shows the created date, the version links and the Version history link for a %s repository",
    async (kind) => {
      const { href, detail } = REPOSITORIES[kind];
      nav.search = `kind=${kind}&pulp_href=${encodeURIComponent(href)}`;
      getRepositoryDetailMock.mockResolvedValue(detail);

      render(<RepositoriesEditPage />);

      const link = await screen.findByRole("link", { name: "Version history" });
      expect(link.getAttribute("href")).toBe(
        `/repositories/versions?kind=${kind}&pulp_href=${encodeURIComponent(href)}`
      );
      expect(screen.getByText("Created")).toBeTruthy();
      expect(screen.getByText(CREATED)).toBeTruthy();
      expect(screen.getByText("Latest version")).toBeTruthy();
      expect(screen.getByText(LATEST_HREF)).toBeTruthy();
      expect(screen.getByText("Versions list")).toBeTruthy();
      expect(screen.getByText(VERSIONS_HREF)).toBeTruthy();
    }
  );
});

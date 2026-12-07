"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminShell } from "@/components/pulp/admin-shell";
import { usePulpAuthContext } from "@/components/pulp/auth-context";
import { usePulpPluginsContext } from "@/components/pulp/plugins-context";
import { useRequireAuth } from "@/components/pulp/use-require-auth";
import { RepositoryModifyModal } from "@/components/pulp/repository-modify-modal";
import { RepositoryVersionSummary } from "@/components/pulp/repository-version-summary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { pulpRepositoryManagementService } from "@/services/pulp/repository-management-service";
import type { PulpRepositoryVersion } from "@/services/pulp/types";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableWrapper,
} from "@/components/ui/table";

function RepositoryVersionsInner() {
  const searchParams = useSearchParams();
  const pulpHref = searchParams.get("pulp_href")?.trim() ?? "";
  const kindParam = searchParams.get("kind");
  const { findPlugin, findPluginForRepositoryHref, isRegistryLoaded } = usePulpPluginsContext();
  const plugin = findPluginForRepositoryHref(pulpHref) ?? (kindParam ? findPlugin(kindParam) : null);
  const kind = plugin?.kind ?? null;

  const { sessionUser, isLoading, isCheckingSession, hasSession, error, setError, logout } =
    usePulpAuthContext();
  const isRedirectingToLogin = useRequireAuth({ hasSession, isCheckingSession });

  const [count, setCount] = useState(0);
  const [versions, setVersions] = useState<PulpRepositoryVersion[]>([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);
  const [rollingBackHref, setRollingBackHref] = useState<string | null>(null);
  const [isModifyModalOpen, setIsModifyModalOpen] = useState(false);

  const versionsRequestRef = useRef(0);

  const loadVersions = useCallback(async () => {
    if (!hasSession || !pulpHref || !kind) return;
    const requestId = ++versionsRequestRef.current;
    setIsLoadingVersions(true);
    setError(null);
    try {
      const data = await pulpRepositoryManagementService.listRepositoryVersions(kind, pulpHref);
      if (versionsRequestRef.current !== requestId) return;
      setCount(data.count);
      setVersions(data.results);
    } catch (e) {
      if (versionsRequestRef.current !== requestId) return;
      setVersions([]);
      setCount(0);
      setError(e instanceof Error ? e.message : "Failed to load repository versions.");
    } finally {
      if (versionsRequestRef.current === requestId) setIsLoadingVersions(false);
    }
  }, [hasSession, pulpHref, kind, setError]);

  useEffect(() => {
    if (!hasSession || !pulpHref || !kind) {
      setVersions([]);
      setCount(0);
      return;
    }

    void loadVersions();

    return () => {
      versionsRequestRef.current += 1;
    };
  }, [hasSession, pulpHref, kind, loadVersions]);

  const latestVersionNumber = versions.reduce((max, v) => Math.max(max, v.number), -Infinity);

  async function handleRollback(version: PulpRepositoryVersion) {
    if (!pulpHref || !kind) return;
    if (
      !window.confirm(
        `Roll back to version ${version.number}? This does not delete anything - it creates a new version whose content matches version ${version.number}.`
      )
    ) {
      return;
    }
    setError(null);
    setRollingBackHref(version.pulp_href);
    try {
      const result = await pulpRepositoryManagementService.modifyRepository(kind, pulpHref, {
        base_version: version.pulp_href,
      });
      if (!result.ok) {
        throw new Error(result.detail);
      }
      await loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rollback failed.");
    } finally {
      setRollingBackHref(null);
    }
  }

  return (
    <AdminShell
      title={plugin ? `${plugin.label} repository versions` : "Repository versions"}
      description="Repository versions from Pulp (content_summary added / removed / present per type)."
      hasSession={hasSession}
      sessionUser={sessionUser}
      isLoading={isLoading || isLoadingVersions || rollingBackHref !== null}
      error={error}
      onLogout={logout}
    >
      {isCheckingSession || isRedirectingToLogin ? (
        <Card>Checking existing session...</Card>
      ) : !pulpHref ? (
        <Card>Missing pulp_href query parameter.</Card>
      ) : !plugin && !isRegistryLoaded ? (
        <Card>Loading…</Card>
      ) : !plugin ? (
        <Card>Unknown repository type for &quot;{pulpHref}&quot;.</Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardTitle>Repository</CardTitle>
            <CardContent className="break-all font-mono text-xs">{pulpHref}</CardContent>
          </Card>
          <Card>
            <CardTitle>Versions ({count})</CardTitle>
            <CardContent>
              <TableWrapper>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell className="whitespace-nowrap">#</TableHeaderCell>
                      <TableHeaderCell className="whitespace-nowrap">Created</TableHeaderCell>
                      <TableHeaderCell>Version href</TableHeaderCell>
                      <TableHeaderCell>Content summary</TableHeaderCell>
                      <TableHeaderCell className="whitespace-nowrap">Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {versions.map((v) => (
                      <TableRow key={v.pulp_href}>
                        <TableCell stack="heading" className="align-top font-medium tabular-nums">
                          <Link
                            href={`/repositories/version?kind=${kind}&pulp_href=${encodeURIComponent(v.pulp_href)}`}
                            className="text-zinc-900 underline decoration-zinc-300 underline-offset-2 hover:decoration-zinc-600 dark:text-zinc-100 dark:decoration-zinc-600 dark:hover:decoration-zinc-400"
                          >
                            {v.number}
                          </Link>
                        </TableCell>
                        <TableCell label="Created" className="align-top whitespace-nowrap text-xs text-zinc-600 dark:text-zinc-400">
                          {v.pulp_created || "—"}
                        </TableCell>
                        <TableCell label="Href" className="align-top break-all font-mono text-xs">
                          <Link
                            href={`/repositories/version?kind=${kind}&pulp_href=${encodeURIComponent(v.pulp_href)}`}
                            className="text-zinc-800 underline decoration-zinc-300 underline-offset-2 hover:decoration-zinc-600 dark:text-zinc-200"
                          >
                            {v.pulp_href}
                          </Link>
                        </TableCell>
                        <TableCell label="Content" className="align-top">
                          <RepositoryVersionSummary version={v} />
                        </TableCell>
                        <TableCell className="align-top whitespace-nowrap">
                          <Button
                            type="button"
                            variant="outline"
                            className="text-xs"
                            disabled={v.number === latestVersionNumber || rollingBackHref !== null}
                            onClick={() => void handleRollback(v)}
                          >
                            {rollingBackHref === v.pulp_href ? "Rolling back…" : "Roll back to this version"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableWrapper>
            </CardContent>
          </Card>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/repositories/list"
              className="inline-flex rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Back to repositories
            </Link>
            <Link
              href={`/repositories/edit?kind=${kind}&pulp_href=${encodeURIComponent(pulpHref)}`}
              className="inline-flex rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Edit repository
            </Link>
            <Link
              href={`/repositories/content?pulp_href=${encodeURIComponent(pulpHref)}`}
              className="inline-flex rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Content
            </Link>
            <Button type="button" variant="outline" onClick={() => setIsModifyModalOpen(true)}>
              Modify content
            </Button>
          </div>
        </div>
      )}
      {isModifyModalOpen && kind ? (
        <RepositoryModifyModal
          kind={kind}
          repositoryHref={pulpHref}
          onClose={() => setIsModifyModalOpen(false)}
          onSaved={() => {
            setIsModifyModalOpen(false);
            void loadVersions();
          }}
        />
      ) : null}
    </AdminShell>
  );
}

export default function RepositoryVersionsPage() {
  return (
    <Suspense fallback={<Card className="p-6">Loading…</Card>}>
      <RepositoryVersionsInner />
    </Suspense>
  );
}

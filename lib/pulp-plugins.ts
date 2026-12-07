/**
 * Registry of Pulp content plugins ("families").
 *
 * Per-plugin repository and remote endpoints follow the same shape, so routes,
 * services and pages read their paths and capabilities from here instead of
 * branching on a hardcoded ("rpm" | "deb" | "file") union. Adding a plugin is a
 * new entry in PULP_PLUGINS, not a new set of near-identical files.
 *
 * Paths and capabilities verified against the OpenAPI spec of a Pulp server
 * running core 3.116.1 with rpm 3.38.5, deb 3.10.0, file, python 3.35.0, npm 0.10.1,
 * gem 0.8.0 and maven 0.25.1.
 */

/**
 * A writable remote field a plugin adds beyond the common set.
 *
 * Routes coerce the value by `type` and pages render it from `label` and
 * `placeholder`, so a plugin's extra fields need no per-kind branches.
 */
export type PulpRemoteField = {
  /** Pulp field name, sent verbatim in the request body. */
  name: string;
  /**
   * "string_list": string[], entered one value per line (or a multi-select when `options`
   * is set). "integer": a safe integer | null. "float": a finite number | null. "json": a JSON object typed as text, used only by
   * gem's `includes`/`excludes`.
   */
  type: "string" | "boolean" | "string_list" | "integer" | "float" | "json";
  /** Rejected before the request when blank. Pulp requires it on create. */
  required?: boolean;
  label: string;
  placeholder?: string;
  /** "string_list" only: render a multi-select of these values instead of a textarea. */
  options?: readonly string[];
  /** "integer" and "float" only: the spec's `minimum`; a smaller value is rejected before the request. */
  minimum?: number;
};

/**
 * A writable property of a plugin's sync request body.
 *
 * The sync route coerces the value by `type` and the sync modal renders one control per
 * field, so a family's sync body needs no per-kind branches.
 */
export type PulpSyncField = {
  /** Pulp field name, sent verbatim in the sync request body. */
  name: string;
  /** "enum": a single choice from `options`. "string_list": zero or more of them. */
  type: "boolean" | "enum" | "string_list";
  label: string;
  /** Initial control value. Falls back to false, the first option, and [] by type. */
  default?: boolean | string;
  /** "enum" and "string_list": the values the server accepts. */
  options?: readonly string[];
  /** "enum" only: display text per option, for values that need explaining. */
  optionLabels?: Readonly<Record<string, string>>;
};

/**
 * Widened to `string` so plugin kinds can come from a runtime-fetched descriptor list
 * (see components/pulp/plugins-context.ts) rather than only this module's compiled-in
 * PULP_PLUGINS. Kept as a named alias so existing type-only imports don't change.
 */
export type PulpPluginKind = string;

/** A content-listing column: a Pulp field name paired with its display label. */
export type PulpContentField = {
  name: string;
  label: string;
};

/** One of a plugin's content-listing endpoints, with the columns to show for it. */
export type PulpContentEndpoint = {
  /** Content list/detail endpoint, e.g. "/content/rpm/packages/". */
  path: string;
  /** Display name for the content-type selector. */
  label: string;
  /** The `pulp_type` for filtering GET /content/. Empty when it could not be determined. */
  contentType: string;
  /** Columns shown when browsing this endpoint, in display order. */
  fields: readonly PulpContentField[];
  /** Byte-size field on the content unit, when it has one. */
  sizeField?: string;
  /** Set when this endpoint cannot serve a `fields=` query (gem 0.8.0 answers 500). */
  fieldsQueryUnsupported?: true;
};

/**
 * What the spec says about a base field no plugin form derives (see BASE_HINT_FIELDS in
 * lib/pulp-plugin-derive.ts): the placeholder for its blank input, its `minimum`, and its `default`
 * when the schema has one. A schema with no `default` never gets one here: Pulp states those in
 * English inside `description`, and only the number a description states can reach `placeholder`.
 */
export type PulpBaseFieldHint = {
  /** "Pulp default (3)" when the description states the number, otherwise "Pulp default". */
  placeholder: string;
  minimum?: number;
  /** The spec's own `default`, the real initial state of the control. Absent when the schema has none. */
  default?: unknown;
};

/** What a form shows for a base field when the spec supplied no hint: no number, no minimum. */
export const FALLBACK_BASE_FIELD_HINT: PulpBaseFieldHint = { placeholder: "Pulp default" };

/**
 * The hint for a base field of a plugin's remote, repository or distribution form, by Pulp field
 * name (download_concurrency, max_retries, retain_checkpoints, hidden, ...). Falls back to
 * FALLBACK_BASE_FIELD_HINT for a descriptor with no derived hints (the static PULP_PLUGINS seed,
 * or a spec that lacks the field).
 */
export function getBaseFieldHint(plugin: PulpPluginDescriptor, field: string): PulpBaseFieldHint {
  return plugin.baseFieldHints?.[field] ?? FALLBACK_BASE_FIELD_HINT;
}

/**
 * Whether the plugin's distribution can be pinned to a repository version. A descriptor with
 * derived hints answers from its distribution POST schema; the static seed has none, so it is
 * assumed to (every distribution schema in the spec declares repository_version).
 */
export function supportsRepositoryVersionBinding(plugin: PulpPluginDescriptor | undefined): boolean {
  return !plugin?.baseFieldHints || "repository_version" in plugin.baseFieldHints;
}

export type PulpPluginDescriptor = {
  kind: PulpPluginKind;
  /** Display name used in page headings, tabs and messages. */
  label: string;
  /** Indefinite article for `label`, so error copy reads "an RPM" / "a Debian". */
  article: "a" | "an";
  repositoryPath: string;
  remotePath: string;
  /** Placeholder shown in the remote URL field of the create/edit form. */
  remoteUrlPlaceholder: string;
  /** What the upstream URL contains (`repodata/`, `dists/`), named in the remote form's hint. */
  remoteUrlMarker?: string;
  /** Placeholder shown in the remote Name field of the create form. */
  remoteNamePlaceholder?: string;
  /** null when the plugin has no publications endpoint. */
  publicationPath: string | null;
  /** Distribution list/create endpoint for this plugin. */
  distributionPath: string;
  /** The family's content endpoints, the first being the one the UI shows by default. */
  contentEndpoints: readonly PulpContentEndpoint[];
  supportsPublish: boolean;
  supportsSync: boolean;
  /**
   * Extra body fields sent when creating a publication (POST publicationPath),
   * alongside the repository href. Debian requires a publication style flag.
   */
  publicationDefaults?: Record<string, unknown>;
  /**
   * The sync endpoint's writable properties beyond `remote`, in the order the schema declares
   * them. Empty when the family cannot sync.
   */
  syncFields: readonly PulpSyncField[];
  /** Writable remote fields beyond the common set. */
  extraRemoteFields: readonly PulpRemoteField[];
  /** Writable repository fields beyond the common set, in Pulp field-name form. */
  extraRepoFields: readonly string[];
  /**
   * The repository fields beyond the common set that the generic edit form renders, typed from
   * the spec: booleans and strings only, without deprecated or date-time fields. Derived; absent
   * on the static seed. Families with a hand-written edit form (rpm, deb, file) do not use it.
   */
  editableRepoFields?: readonly PulpRemoteField[];
  /**
   * Hints for the base fields every form of a resource shares and the deriver therefore leaves
   * out of the extra fields, keyed by field name. Derived from the spec; absent on the static seed.
   * Read through getBaseFieldHint.
   */
  baseFieldHints?: Readonly<Record<string, PulpBaseFieldHint>>;
};

export const PULP_PLUGINS: readonly PulpPluginDescriptor[] = [
  {
    kind: "rpm",
    label: "RPM",
    article: "an",
    repositoryPath: "/repositories/rpm/rpm/",
    remotePath: "/remotes/rpm/rpm/",
    remoteUrlPlaceholder: "https://dl.fedoraproject.org/pub/epel/9/Everything/x86_64/",
    remoteUrlMarker: "repodata/",
    remoteNamePlaceholder: "epel-9",
    publicationPath: "/publications/rpm/rpm/",
    distributionPath: "/distributions/rpm/rpm/",
    contentEndpoints: [
      {
        path: "/content/rpm/packages/",
        label: "Packages",
        contentType: "rpm.package",
        fields: [
          { name: "name", label: "Name" },
          { name: "epoch", label: "Epoch" },
          { name: "version", label: "Version" },
          { name: "release", label: "Release" },
          { name: "arch", label: "Arch" },
        ],
        sizeField: "size_package",
      },
    ],
    supportsPublish: true,
    supportsSync: true,
    syncFields: [
      {
        name: "sync_policy",
        type: "enum",
        label: "Sync policy",
        default: "additive",
        options: ["additive", "mirror_complete", "mirror_content_only"],
        optionLabels: {
          additive: "additive — add new content, keep existing",
          mirror_complete: "mirror_complete — match remote exactly (metadata + content)",
          mirror_content_only: "mirror_content_only — match remote content, regenerate metadata",
        },
      },
      { name: "skip_types", type: "string_list", label: "Skip types", options: ["srpm", "treeinfo"] },
      {
        name: "optimize",
        type: "boolean",
        label: "Optimize (skip sync if nothing upstream changed)",
        default: true,
      },
    ],
    extraRemoteFields: [],
    extraRepoFields: [
      "autopublish",
      "metadata_signing_service",
      "retain_package_versions",
      "metadata_checksum_type",
      "package_checksum_type",
      "gpgcheck",
      "repo_gpgcheck",
      "sqlite_metadata",
    ],
  },
  {
    kind: "deb",
    label: "Debian",
    article: "a",
    repositoryPath: "/repositories/deb/apt/",
    remotePath: "/remotes/deb/apt/",
    remoteUrlPlaceholder: "http://deb.debian.org/debian",
    remoteUrlMarker: "dists/",
    remoteNamePlaceholder: "debian-bookworm",
    publicationPath: "/publications/deb/apt/",
    distributionPath: "/distributions/deb/apt/",
    contentEndpoints: [
      {
        path: "/content/deb/packages/",
        label: "Packages",
        contentType: "deb.package",
        fields: [
          { name: "package", label: "Package" },
          { name: "version", label: "Version" },
          { name: "architecture", label: "Architecture" },
          { name: "relative_path", label: "Relative path" },
        ],
      },
    ],
    supportsPublish: true,
    supportsSync: true,
    publicationDefaults: { simple: true },
    syncFields: [
      {
        name: "mirror",
        type: "boolean",
        label: "Mirror (match remote exactly, removing content not present upstream)",
        default: false,
      },
      {
        name: "optimize",
        type: "boolean",
        label: "Optimize (skip sync if nothing upstream changed)",
        default: true,
      },
    ],
    extraRemoteFields: [
      {
        name: "distributions",
        type: "string",
        required: true,
        label: "Distributions",
        placeholder: "bookworm bookworm-updates",
      },
      { name: "components", type: "string", label: "Components", placeholder: "main contrib" },
      {
        name: "architectures",
        type: "string",
        label: "Architectures",
        placeholder: "amd64 arm64",
      },
      {
        name: "gpgkey",
        type: "string",
        label: "GPG public key",
        placeholder: "-----BEGIN PGP PUBLIC KEY BLOCK-----",
      },
      { name: "sync_sources", type: "boolean", label: "Sync source packages" },
      { name: "sync_udebs", type: "boolean", label: "Sync installer (udeb) packages" },
      { name: "sync_installer", type: "boolean", label: "Sync installer files" },
      {
        name: "ignore_missing_package_indices",
        type: "boolean",
        label: "Ignore missing package indices",
      },
    ],
    extraRepoFields: ["structured_repo"],
  },
  {
    kind: "file",
    label: "File",
    article: "a",
    repositoryPath: "/repositories/file/file/",
    remotePath: "/remotes/file/file/",
    remoteUrlPlaceholder: "https://example.com/path/to/PULP_MANIFEST",
    remoteUrlMarker: "PULP_MANIFEST",
    publicationPath: "/publications/file/file/",
    distributionPath: "/distributions/file/file/",
    contentEndpoints: [
      {
        path: "/content/file/files/",
        label: "Files",
        contentType: "file.file",
        fields: [
          { name: "relative_path", label: "Relative path" },
          { name: "sha256", label: "SHA256" },
        ],
      },
    ],
    supportsPublish: true,
    supportsSync: true,
    syncFields: [
      {
        name: "mirror",
        type: "boolean",
        label: "Mirror (match remote exactly, removing content not present upstream)",
        default: false,
      },
      {
        name: "optimize",
        type: "boolean",
        label: "Optimize (skip sync if nothing upstream changed)",
        default: true,
      },
    ],
    extraRemoteFields: [],
    extraRepoFields: ["autopublish", "manifest"],
  },
  {
    kind: "python",
    label: "Python",
    article: "a",
    repositoryPath: "/repositories/python/python/",
    remotePath: "/remotes/python/python/",
    remoteUrlPlaceholder: "https://pypi.org/",
    publicationPath: "/publications/python/pypi/",
    distributionPath: "/distributions/python/pypi/",
    contentEndpoints: [
      {
        path: "/content/python/packages/",
        label: "Packages",
        contentType: "python.python",
        fields: [
          { name: "name", label: "Name" },
          { name: "version", label: "Version" },
          { name: "filename", label: "Filename" },
          { name: "packagetype", label: "Package type" },
        ],
        sizeField: "size",
      },
    ],
    supportsPublish: true,
    supportsSync: true,
    syncFields: [
      {
        name: "mirror",
        type: "boolean",
        label: "Mirror (match remote exactly, removing content not present upstream)",
        default: false,
      },
    ],
    extraRemoteFields: [
      {
        name: "includes",
        type: "string_list",
        label: "Includes",
        placeholder: "django\nrequests",
      },
      {
        name: "excludes",
        type: "string_list",
        label: "Excludes",
        placeholder: "django-allauth",
      },
      { name: "prereleases", type: "boolean", label: "Sync pre-releases" },
      {
        name: "package_types",
        type: "string_list",
        label: "Package types",
        options: [
          "bdist_dmg",
          "bdist_dumb",
          "bdist_egg",
          "bdist_msi",
          "bdist_rpm",
          "bdist_wheel",
          "bdist_wininst",
          "sdist",
        ],
      },
      {
        name: "keep_latest_packages",
        type: "integer",
        label: "Keep latest packages",
        placeholder: "0 keeps all versions",
      },
      {
        name: "exclude_platforms",
        type: "string_list",
        label: "Exclude platforms",
        options: ["windows", "macos", "freebsd", "linux"],
      },
      { name: "provenance", type: "boolean", label: "Sync provenance files" },
    ],
    extraRepoFields: [],
  },
  {
    kind: "npm",
    label: "npm",
    article: "an",
    repositoryPath: "/repositories/npm/npm/",
    remotePath: "/remotes/npm/npm/",
    remoteUrlPlaceholder: "https://registry.npmjs.org/",
    publicationPath: null,
    distributionPath: "/distributions/npm/npm/",
    contentEndpoints: [
      {
        path: "/content/npm/packages/",
        label: "Packages",
        contentType: "npm.package",
        fields: [
          { name: "name", label: "Name" },
          { name: "version", label: "Version" },
          { name: "relative_path", label: "Relative path" },
        ],
      },
    ],
    supportsPublish: false,
    supportsSync: true,
    syncFields: [
      {
        name: "mirror",
        type: "boolean",
        label: "Mirror (match remote exactly, removing content not present upstream)",
        default: false,
      },
    ],
    extraRemoteFields: [],
    extraRepoFields: [],
  },
  {
    kind: "gem",
    label: "Gem",
    article: "a",
    repositoryPath: "/repositories/gem/gem/",
    remotePath: "/remotes/gem/gem/",
    remoteUrlPlaceholder: "https://rubygems.org/",
    publicationPath: "/publications/gem/gem/",
    distributionPath: "/distributions/gem/gem/",
    contentEndpoints: [
      {
        path: "/content/gem/gem/",
        label: "Gems",
        contentType: "gem.gem",
        fieldsQueryUnsupported: true,
        fields: [
          { name: "name", label: "Name" },
          { name: "version", label: "Version" },
          { name: "platform", label: "Platform" },
          { name: "prerelease", label: "Prerelease" },
        ],
      },
    ],
    supportsPublish: true,
    supportsSync: true,
    syncFields: [
      {
        name: "mirror",
        type: "boolean",
        label: "Mirror (match remote exactly, removing content not present upstream)",
        default: false,
      },
    ],
    extraRemoteFields: [
      { name: "prereleases", type: "boolean", label: "Sync pre-releases" },
      {
        name: "includes",
        type: "json",
        label: "Includes",
        placeholder: '{"rails": "~>7.0"}',
      },
      {
        name: "excludes",
        type: "json",
        label: "Excludes",
        placeholder: '{"rails": "~>6.0"}',
      },
    ],
    extraRepoFields: [],
  },
  {
    kind: "maven",
    label: "Maven",
    article: "a",
    repositoryPath: "/repositories/maven/maven/",
    remotePath: "/remotes/maven/maven/",
    remoteUrlPlaceholder: "https://repo1.maven.org/maven2/",
    publicationPath: null,
    distributionPath: "/distributions/maven/maven/",
    contentEndpoints: [
      {
        path: "/content/maven/artifact/",
        label: "Artifacts",
        contentType: "maven.artifact",
        fields: [
          { name: "group_id", label: "Group ID" },
          { name: "artifact_id", label: "Artifact ID" },
          { name: "version", label: "Version" },
          { name: "filename", label: "Filename" },
        ],
      },
    ],
    supportsPublish: false,
    supportsSync: false,
    syncFields: [],
    extraRemoteFields: [],
    extraRepoFields: [],
  },
] as const;

/**
 * Matching logic below takes the descriptor list as its first argument so it can run against
 * either the compiled-in PULP_PLUGINS (the module-level exports here) or a runtime-fetched list
 * (components/pulp/plugins-context.ts). Keep this the single copy of each match; do not
 * duplicate it against a second list.
 */

export function isPulpPluginKindIn(
  plugins: readonly PulpPluginDescriptor[],
  value: unknown
): value is PulpPluginKind {
  return typeof value === "string" && plugins.some((p) => p.kind === value);
}

/** Descriptor for a kind, or null when the kind is unknown. */
export function findPulpPluginIn(
  plugins: readonly PulpPluginDescriptor[],
  kind: string
): PulpPluginDescriptor | null {
  return plugins.find((p) => p.kind === kind) ?? null;
}

/**
 * Descriptor for the plugin whose repositoryPath appears in a repository href (relative API
 * path or absolute URL), or null when the href matches no plugin.
 */
export function findPluginForRepositoryHrefIn(
  plugins: readonly PulpPluginDescriptor[],
  href: string
): PulpPluginDescriptor | null {
  return plugins.find((p) => href.includes(p.repositoryPath)) ?? null;
}

/**
 * Descriptor for the plugin whose remotePath appears in a remote href (relative API path or
 * absolute URL), or null when the href matches no plugin.
 */
export function findPluginForRemoteHrefIn(
  plugins: readonly PulpPluginDescriptor[],
  href: string
): PulpPluginDescriptor | null {
  return plugins.find((p) => href.includes(p.remotePath)) ?? null;
}

/**
 * Kind, endpoint path and id extracted from a content unit href (relative API path or absolute
 * URL) whose path matches one of a plugin's content endpoints, or null when none matches.
 */
export function findContentForHrefIn(
  plugins: readonly PulpPluginDescriptor[],
  href: string
): { kind: PulpPluginKind; path: string; id: string } | null {
  for (const plugin of plugins) {
    for (const endpoint of plugin.contentEndpoints) {
      const index = href.indexOf(endpoint.path);
      if (index === -1) continue;
      const id = href.slice(index + endpoint.path.length).replace(/\/+$/, "").split("/")[0];
      if (id) {
        return { kind: plugin.kind, path: endpoint.path, id };
      }
    }
  }
  return null;
}

/** Descriptor for a kind. Throws when the kind is unknown; use in client code where the kind is typed. */
export function getPulpPluginIn(
  plugins: readonly PulpPluginDescriptor[],
  kind: PulpPluginKind
): PulpPluginDescriptor {
  const plugin = findPulpPluginIn(plugins, kind);
  if (!plugin) {
    throw new Error(`Unknown Pulp plugin kind: ${kind}`);
  }
  return plugin;
}

export function isPulpPluginKind(value: unknown): value is PulpPluginKind {
  return isPulpPluginKindIn(PULP_PLUGINS, value);
}

/** Descriptor for a kind, or null when the kind is unknown. */
export function findPulpPlugin(kind: string): PulpPluginDescriptor | null {
  return findPulpPluginIn(PULP_PLUGINS, kind);
}

/**
 * Descriptor for the plugin whose repositoryPath appears in a repository href (relative API
 * path or absolute URL), or null when the href matches no plugin.
 */
export function findPluginForRepositoryHref(href: string): PulpPluginDescriptor | null {
  return findPluginForRepositoryHrefIn(PULP_PLUGINS, href);
}

/**
 * Kind, endpoint path and id extracted from a content unit href (relative API path or absolute
 * URL) whose path matches one of a plugin's content endpoints, or null when none matches.
 */
export function findContentForHref(
  href: string
): { kind: PulpPluginKind; path: string; id: string } | null {
  return findContentForHrefIn(PULP_PLUGINS, href);
}

/** Descriptor for a kind. Throws when the kind is unknown; use in client code where the kind is typed. */
export function getPulpPlugin(kind: PulpPluginKind): PulpPluginDescriptor {
  return getPulpPluginIn(PULP_PLUGINS, kind);
}

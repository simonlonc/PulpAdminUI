// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RepositoryEditDebForm } from "@/components/pulp/repository-edit-deb-form";
import { RepositoryEditFileForm } from "@/components/pulp/repository-edit-file-form";
import { RepositoryEditGenericForm } from "@/components/pulp/repository-edit-generic-form";
import { RepositoryEditRpmForm } from "@/components/pulp/repository-edit-rpm-form";
import type { RepositoryUpdatePayload } from "@/services/pulp/types";

afterEach(() => {
  cleanup();
});

const base: RepositoryUpdatePayload = {
  name: "repo",
  description: null,
  retain_repo_versions: null,
  retain_checkpoints: null,
  remote: null,
  autopublish: false,
  structured_repo: false,
  retain_package_versions: 0,
  gpgcheck: 0,
  repo_gpgcheck: 0,
  sqlite_metadata: false,
};

const formProps = {
  remotes: [],
  pulpHref: "/pulp/api/v3/repositories/x/y/abc/",
  canOnRepo: () => true,
  isSubmitting: false,
  saveAlsoPublish: false,
  setSaveAlsoPublish: () => {},
  saveAlsoDistribute: false,
  setSaveAlsoDistribute: () => {},
  onSubmit: () => {},
};

const forms = {
  file: (value: RepositoryUpdatePayload, onChange = () => {}) => (
    <RepositoryEditFileForm {...formProps} value={value} onChange={onChange} />
  ),
  deb: (value: RepositoryUpdatePayload, onChange = () => {}) => (
    <RepositoryEditDebForm {...formProps} value={value} onChange={onChange} />
  ),
  rpm: (value: RepositoryUpdatePayload, onChange = () => {}) => (
    <RepositoryEditRpmForm {...formProps} value={value} onChange={onChange} />
  ),
  generic: (value: RepositoryUpdatePayload, onChange = () => {}) => (
    <RepositoryEditGenericForm {...formProps} fields={[]} supportsPublish={false} value={value} onChange={onChange} />
  ),
};

const details = (container: HTMLElement) => container.querySelector("details")!;

describe.each(Object.keys(forms) as (keyof typeof forms)[])("repository edit form (%s) retain_checkpoints", (kind) => {
  it("keeps the Advanced section closed when retain_checkpoints is unset", () => {
    const { container } = render(forms[kind](base));
    expect(details(container).open).toBe(false);
    expect(screen.getByText("Advanced")).toBeTruthy();
  });

  it("opens the section, counts the field and shows the stored value when it is set", () => {
    const { container } = render(forms[kind]({ ...base, retain_checkpoints: 4 }));
    expect(details(container).open).toBe(true);
    expect(screen.getByText("Advanced (1 set)")).toBeTruthy();
    const input = screen.getByLabelText("Retain checkpoints (optional)") as HTMLInputElement;
    expect(input.value).toBe("4");
    expect(input.min).toBe("1");
    expect(input.placeholder).toBe("Keep all");
  });

  it("reports a typed number, and null when cleared", () => {
    const onChange = vi.fn();
    render(forms[kind]({ ...base, retain_checkpoints: 4 }, onChange));
    const input = screen.getByLabelText("Retain checkpoints (optional)");
    fireEvent.change(input, { target: { value: "7" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ retain_checkpoints: 7 }));
    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ retain_checkpoints: null }));
  });

  it("shows a bad stored or typed value with a message and an open section instead of rewriting it", () => {
    const { container } = render(forms[kind]({ ...base, retain_checkpoints: 0 }));
    expect(details(container).open).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe("Retain checkpoints must be a whole number of at least 1.");
    expect((screen.getByLabelText("Retain checkpoints (optional)") as HTMLInputElement).value).toBe("0");
  });
});

describe("repository edit form (generic) editable fields", () => {
  const fields = [
    { name: "gpgkey", type: "string" as const, label: "Gpgkey" },
    { name: "private", type: "boolean" as const, label: "Private" },
  ];

  function renderGeneric(value: RepositoryUpdatePayload, onChange = vi.fn(), supportsPublish = false) {
    render(
      <RepositoryEditGenericForm
        {...formProps}
        fields={fields}
        supportsPublish={supportsPublish}
        value={value}
        onChange={onChange}
      />
    );
    return onChange;
  }

  it("shows each field's stored value", () => {
    renderGeneric({ ...base, extra: { gpgkey: "KEY", private: true } });
    expect((screen.getByLabelText("Gpgkey (optional)") as HTMLInputElement).value).toBe("KEY");
    expect((screen.getByLabelText("Private") as HTMLInputElement).checked).toBe(true);
  });

  it("reports edits into extra, keeping the other fields", () => {
    const onChange = renderGeneric({ ...base, extra: { gpgkey: null, private: false } });
    fireEvent.click(screen.getByLabelText("Private"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "repo", extra: { gpgkey: null, private: true } })
    );
    fireEvent.change(screen.getByLabelText("Gpgkey (optional)"), { target: { value: "K" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ extra: { gpgkey: "K", private: false } }));
  });

  it("offers publishing only when the family supports it", () => {
    renderGeneric(base);
    expect(screen.queryByText("Publish repository")).toBeNull();
    cleanup();
    renderGeneric(base, vi.fn(), true);
    expect(screen.getByText("Publish repository")).toBeTruthy();
  });
});

describe.each(Object.keys(forms) as (keyof typeof forms)[])("repository edit form (%s) distribute checkbox", (kind) => {
  it("renders the Create or update distribution checkbox", () => {
    render(forms[kind](base));
    expect(screen.getByLabelText("Create or update distribution")).toBeTruthy();
  });

  it("calls setSaveAlsoDistribute(true) when the checkbox is ticked", () => {
    const setSaveAlsoDistribute = vi.fn();
    render(
      kind === "file"
        ? <RepositoryEditFileForm {...formProps} setSaveAlsoDistribute={setSaveAlsoDistribute} value={base} onChange={() => {}} />
        : kind === "deb"
          ? <RepositoryEditDebForm {...formProps} setSaveAlsoDistribute={setSaveAlsoDistribute} value={base} onChange={() => {}} />
          : kind === "rpm"
            ? <RepositoryEditRpmForm {...formProps} setSaveAlsoDistribute={setSaveAlsoDistribute} value={base} onChange={() => {}} />
            : <RepositoryEditGenericForm {...formProps} setSaveAlsoDistribute={setSaveAlsoDistribute} fields={[]} supportsPublish={false} value={base} onChange={() => {}} />
    );
    const checkbox = screen.getByLabelText("Create or update distribution") as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(setSaveAlsoDistribute).toHaveBeenCalledWith(true);
  });
});

describe("deb and file forms", () => {
  it("deb form does not show RPM-only message", () => {
    render(forms.deb(base));
    expect(screen.queryByText(/RPM-only/)).toBeNull();
  });

  it("file form does not show only-for-RPM message", () => {
    render(forms.file(base));
    expect(screen.queryByText(/only for RPM/)).toBeNull();
  });
});

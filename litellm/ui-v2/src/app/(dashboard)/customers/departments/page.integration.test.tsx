import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { fireEvent, renderWithProviders, screen, testQueryClient, within } from "../../../../../tests/test-utils";
import DepartmentsPage from "./page";
import type { Department, DepartmentTeam } from "./departmentApi";

const identity = vi.hoisted(() => ({ userRole: "Admin", isViewOnly: false, userId: "admin" }));

vi.mock("@/app/(dashboard)/hooks/useAuthorized", () => ({
  default: () => ({ ...identity, accessToken: "test-key", isLoading: false }),
}));

const collection = "/management/v1/customer_department_organizations";
const organization = "/management/v1/customer_organizations/customer-a";
const departmentPath = `${organization}/departments`;

function unit(org_unit_id: string, name: string, parent_unit_id: string | null): Department {
  return { org_unit_id, name, parent_unit_id, customer_org_id: "customer-a" };
}

interface NetworkState {
  departments: Department[];
  teams: DepartmentTeam[];
  admins: string[];
}

function mockDepartmentProxy(state: NetworkState) {
  return vi.fn(async (request: Request) => {
    const { pathname } = new URL(request.url);
    if (request.method === "GET") {
      if (pathname === collection) return Response.json([{ customer_org_id: "customer-a", alias: "Customer A" }]);
      if (pathname === departmentPath) return Response.json(state.departments);
      if (pathname === `${organization}/department_teams`) return Response.json(state.teams);
      if (pathname.endsWith("/admins")) return Response.json(state.admins);
    }
    if (request.method === "POST" && pathname === departmentPath) {
      const data = await request.json();
      expect(data).toEqual({ name: "Platform", parent_unit_id: "engineering" });
      const child = unit("platform", data.name, data.parent_unit_id);
      state.departments.push(child);
      return Response.json(child, { status: 201 });
    }
    if (request.method === "PUT" && pathname === `${organization}/department_team_placements/legacy`) {
      expect(await request.json()).toEqual({ org_unit_id: "platform" });
      state.teams = [{ customer_team_id: "legacy", org_unit_id: "platform", alias: "Legacy team" }];
      return Response.json(state.teams[0]);
    }
    if (pathname === `${departmentPath}/platform/admins/reader-123`) {
      if (request.method === "PUT") state.admins = ["reader-123"];
      if (request.method === "DELETE") state.admins = [];
      return new Response(null, { status: 204 });
    }
    if (request.method === "GET" && pathname.endsWith("/members")) return Response.json([]);
    throw new Error(`Unexpected request: ${request.method} ${pathname}`);
  });
}

beforeEach(() => {
  identity.userRole = "Admin";
  identity.isViewOnly = false;
  identity.userId = "admin";
  testQueryClient.clear();
});
afterEach(() => {
  testQueryClient.clear();
  vi.unstubAllGlobals();
});

describe("Customer department management", () => {
  it("creates a subdepartment, places a legacy team there and manages a direct grant", async () => {
    vi.stubGlobal(
      "fetch",
      mockDepartmentProxy({
        departments: [unit("engineering", "Engineering", null)],
        teams: [{ customer_team_id: "legacy", org_unit_id: null, alias: "Legacy team" }],
        admins: [],
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<DepartmentsPage />, { searchParams: { org: "customer-a", department: "engineering" } });

    await user.click(await screen.findByRole("button", { name: "Add department" }));
    const create = await screen.findByRole("dialog", { name: "Add department" });
    fireEvent.change(within(create).getByRole("textbox", { name: "Name" }), { target: { value: "Platform" } });
    await user.click(within(create).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("heading", { name: "Platform" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Grant access" }));
    const grant = await screen.findByRole("dialog", { name: "Grant access" });
    fireEvent.change(within(grant).getByRole("textbox", { name: "Internal user ID" }), {
      target: { value: "reader-123" },
    });
    await user.click(within(grant).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("reader-123", { exact: true })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Revoke access" }));
    const revoke = await screen.findByRole("dialog", { name: "Revoke access" });
    await user.click(within(revoke).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("No direct administrators.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Customer root" }));
    await user.click(await screen.findByRole("button", { name: "Move team" }));
    const move = await screen.findByRole("dialog", { name: "Move team" });
    await user.selectOptions(within(move).getByRole("combobox", { name: "Destination department" }), "unit:platform");
    await user.click(within(move).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Legacy team" })).toBeInTheDocument();
  });

  it("exposes only the delegated subtree and submits the full current membership when changing a default team", async () => {
    identity.userRole = "Internal User";
    identity.userId = "delegated";
    const mock = vi.fn(async (request: Request) => {
      const { pathname } = new URL(request.url);
      if (pathname === collection) return Response.json([{ customer_org_id: "customer-a", alias: "Customer A" }]);
      if (pathname === departmentPath) {
        return Response.json([unit("branch", "Granted branch", "hidden-ancestor"), unit("child", "Child", "branch")]);
      }
      if (pathname === `${organization}/department_teams`) {
        return Response.json([
          { customer_team_id: "one", org_unit_id: "branch", alias: "Team One" },
          { customer_team_id: "two", org_unit_id: "child", alias: "Team Two" },
        ]);
      }
      if (pathname.endsWith("/members")) {
        return Response.json([
          { customer_member_id: "editable", alias: "Editable member", parent_team_ids: ["one", "two"] },
          { customer_member_id: "restricted", alias: "Restricted member", parent_team_ids: null },
        ]);
      }
      if (pathname.endsWith("/members/editable/teams")) {
        expect(request.method).toBe("PUT");
        expect(await request.json()).toEqual({
          parent_team_ids: ["two", "one"],
          expected_parent_team_ids: ["one", "two"],
        });
        return Response.json(
          { detail: "Reload the member's teams before saving the new team assignments." },
          { status: 409 },
        );
      }
      throw new Error(`Unexpected request: ${pathname}`);
    });
    vi.stubGlobal("fetch", mock);
    const user = userEvent.setup();
    renderWithProviders(<DepartmentsPage />, {
      searchParams: { org: "customer-a", department: "branch", team: "one" },
    });

    expect(await screen.findByRole("button", { name: "Child" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Customer root" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Grant access" })).not.toBeInTheDocument();
    expect(await screen.findByText("Restricted member")).toBeInTheDocument();
    expect(screen.getByText(/Only an administrator with access to all of this member’s teams/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit team memberships" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit team memberships" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Default team" }), "two");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Reload the member's teams");
  });
});

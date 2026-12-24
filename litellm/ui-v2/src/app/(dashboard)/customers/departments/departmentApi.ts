import { useQuery } from "@tanstack/react-query";
import { backgroundFetchClient, fetchClient } from "@/lib/http/api";
import type { components } from "@/lib/http/schema";
import { isProxyAdminRole } from "@/utils/roles";

export type Department = components["schemas"]["Unit"];
export type DepartmentTeam = components["schemas"]["UnitTeam"];
export type DepartmentMember = components["schemas"]["UnitMember"];

const CUSTOMERS = "/management/v1/customer_department_organizations";
const DEPARTMENTS = "/management/v1/customer_organizations/{customer_org_id}/departments";
const DEPARTMENT = "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}";
const TEAMS = "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}/teams";
const TEAM = "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}/teams/{team_id}";
const MEMBERS =
  "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}/teams/{team_id}/members";
const ADMINS = "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}/admins";
const ADMIN = "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}/admins/{user_id}";

const PAGE_SIZE = 100;
type PageParams = { offset: number; limit: number };

async function allPages<T>(fetchPage: (params: PageParams) => Promise<readonly T[] | undefined>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = (await fetchPage({ offset, limit: PAGE_SIZE })) ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export function departmentAccess(userRole: string, isViewOnly: boolean) {
  const proxyAdmin = !isViewOnly && isProxyAdminRole(userRole);
  const internalUser = !isViewOnly && (userRole === "Internal User" || userRole === "internal_user");
  return { proxyAdmin, internalUser };
}

export const departmentKey = (userId: string | null) => ["customer-departments", userId] as const;

export function useDepartmentGrant(userId: string | null, enabled: boolean) {
  const query = {
    queryKey: [...departmentKey(userId), "has-grant"],
    enabled,
    retry: false,
    staleTime: 30_000,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const response = await backgroundFetchClient.GET(CUSTOMERS, { params: { query: { limit: 1 } }, signal });
      return Boolean(response.data?.length);
    },
  } as const;
  const { data } = useQuery(query);
  return enabled && data === true;
}

export function loadDepartmentCustomers(signal: AbortSignal) {
  return allPages(async (query) => (await fetchClient.GET(CUSTOMERS, { params: { query }, signal })).data);
}

export function loadDepartments(customer_org_id: string, signal: AbortSignal) {
  return allPages(async (query) => {
    return (await fetchClient.GET(DEPARTMENTS, { params: { path: { customer_org_id }, query }, signal })).data;
  });
}

export function loadDepartmentTeams(customer_org_id: string, signal: AbortSignal) {
  return allPages(async (query) => {
    return (
      await fetchClient.GET("/management/v1/customer_organizations/{customer_org_id}/department_teams", {
        params: { path: { customer_org_id }, query },
        signal,
      })
    ).data;
  });
}

export function loadDepartmentMembers(
  customer_org_id: string,
  org_unit_id: string,
  team_id: string,
  signal: AbortSignal,
) {
  return allPages(async (query) => {
    return (
      await fetchClient.GET(MEMBERS, { params: { path: { customer_org_id, org_unit_id, team_id }, query }, signal })
    ).data;
  });
}

export async function loadDepartmentAdmins(customer_org_id: string, org_unit_id: string, signal: AbortSignal) {
  return (await fetchClient.GET(ADMINS, { params: { path: { customer_org_id, org_unit_id } }, signal })).data ?? [];
}

export type DepartmentAction =
  | { kind: "createDepartment"; parent: string | null }
  | { kind: "renameDepartment" | "moveDepartment" | "deleteDepartment"; department: Department }
  | { kind: "createTeam" | "grant"; department: Department }
  | { kind: "moveTeam" | "renameTeam" | "deleteTeam" | "createMember"; team: DepartmentTeam }
  | { kind: "revoke"; department: Department; userId: string }
  | { kind: "memberTeams"; team: DepartmentTeam; member: DepartmentMember; currentTeams: readonly string[] };

interface FormValues {
  text: string;
  destination: string | null;
  teamIds: readonly string[];
}

export async function saveDepartmentAction(customer_org_id: string, action: DepartmentAction, values: FormValues) {
  const customer = { customer_org_id };
  if (action.kind === "createDepartment") {
    const { data } = await fetchClient.POST(DEPARTMENTS, {
      params: { path: customer },
      body: { name: values.text, parent_unit_id: action.parent },
    });
    return { selectedDepartment: data?.org_unit_id };
  }
  if (action.kind === "moveTeam") {
    await fetchClient.PUT(
      "/management/v1/customer_organizations/{customer_org_id}/department_team_placements/{team_id}",
      {
        params: { path: { ...customer, team_id: action.team.customer_team_id } },
        body: { org_unit_id: values.destination },
      },
    );
    return { selectedDepartment: values.destination, selectedTeam: action.team.customer_team_id };
  }
  if ("department" in action) {
    const params = { path: { ...customer, org_unit_id: action.department.org_unit_id } };
    switch (action.kind) {
      case "renameDepartment":
        await fetchClient.PATCH(DEPARTMENT, { params, body: { name: values.text } });
        break;
      case "moveDepartment":
        await fetchClient.PATCH(DEPARTMENT, { params, body: { parent_unit_id: values.destination } });
        break;
      case "deleteDepartment":
        await fetchClient.DELETE(DEPARTMENT, { params });
        return { selectedDepartment: null, selectedTeam: null };
      case "createTeam": {
        const { data } = await fetchClient.POST(TEAMS, { params, body: { alias: values.text } });
        return { selectedTeam: data?.customer_team_id };
      }
      case "grant":
        await fetchClient.PUT(ADMIN, { params: { path: { ...params.path, user_id: values.text } } });
        break;
      case "revoke":
        await fetchClient.DELETE(ADMIN, { params: { path: { ...params.path, user_id: action.userId } } });
        break;
    }
    return {};
  }
  if (!action.team.org_unit_id) return {};
  const path = { ...customer, org_unit_id: action.team.org_unit_id, team_id: action.team.customer_team_id };
  switch (action.kind) {
    case "renameTeam":
      await fetchClient.PATCH(TEAM, { params: { path }, body: { alias: values.text } });
      break;
    case "deleteTeam":
      await fetchClient.DELETE(TEAM, { params: { path } });
      return { selectedTeam: null };
    case "createMember":
      await fetchClient.POST(MEMBERS, { params: { path }, body: { alias: values.text || null } });
      break;
    case "memberTeams":
      await fetchClient.PUT(
        "/management/v1/customer_organizations/{customer_org_id}/departments/{org_unit_id}/teams/{team_id}/members/{member_id}/teams",
        {
          params: { path: { ...path, member_id: action.member.customer_member_id } },
          body: { parent_team_ids: [...values.teamIds], expected_parent_team_ids: [...action.currentTeams] },
        },
      );
      break;
  }
  return {};
}

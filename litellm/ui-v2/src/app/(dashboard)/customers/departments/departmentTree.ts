import type { Department, DepartmentTeam } from "./departmentApi";

function compareLabel(a: string, b: string) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export const departmentTeamLabel = (team: DepartmentTeam) => team.alias || team.customer_team_id;

export function listDepartmentTree(departments: readonly Department[]) {
  const ids = new Set(departments.map((item) => item.org_unit_id));
  const children = new Map<string | null, Department[]>();
  for (const department of departments) {
    const parent = department.parent_unit_id ?? null;
    // A direct grant can be below an ancestor that the caller cannot read.
    const visibleParent = parent && ids.has(parent) ? parent : null;
    const siblings = children.get(visibleParent) ?? [];
    siblings.push(department);
    children.set(visibleParent, siblings);
  }
  const ordered = (parent: string | null, depth: number) =>
    (children.get(parent) ?? [])
      .sort((a, b) => compareLabel(a.name, b.name))
      .map((department) => ({ department, depth }));
  const stack = ordered(null, 0).reverse();
  const rows: ReturnType<typeof ordered> = [];
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    stack.push(...ordered(row.department.org_unit_id, row.depth + 1).reverse());
  }
  return rows;
}

export function isInDepartmentSubtree(
  department: Department,
  ancestorId: string,
  departmentsById: ReadonlyMap<string, Department>,
) {
  let current: Department | undefined = department;
  while (current) {
    if (current.org_unit_id === ancestorId) return true;
    current = current.parent_unit_id ? departmentsById.get(current.parent_unit_id) : undefined;
  }
  return false;
}

export function orderMemberTeams(teamIds: readonly string[], primaryTeam: string) {
  return [primaryTeam, ...teamIds.filter((teamId) => teamId !== primaryTeam)];
}

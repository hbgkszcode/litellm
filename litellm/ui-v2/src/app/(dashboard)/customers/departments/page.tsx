"use client";

import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useQueryStates } from "nuqs";
import { Building2, FolderTree, Plus, Users } from "lucide-react";
import { toast } from "@/lib/toast";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageHeader, PageHeaderTitle } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { extractProxyErrorMessage } from "@/lib/http/client";
import { cn } from "@/lib/cva.config";
import {
  departmentAccess,
  departmentKey,
  loadDepartmentAdmins,
  loadDepartmentCustomers,
  loadDepartmentMembers,
  loadDepartments,
  loadDepartmentTeams,
  type Department,
  type DepartmentAction,
  type DepartmentTeam,
  type saveDepartmentAction,
} from "./departmentApi";
import { departmentRoute } from "./departmentRoute";
import { departmentTeamLabel, listDepartmentTree } from "./departmentTree";
import DepartmentActionDialog from "./DepartmentActionDialog";

const ROOT = "root";
const SELECT_STYLE =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function LoadError({ query }: { query: { error: unknown; refetch: () => Promise<unknown> } }) {
  return <ErrorState message={extractProxyErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
}

function Pending() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t("customerPortal.departments.loading")}
    </p>
  );
}

function QueryContent<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isError) return <LoadError query={query} />;
  if (query.isPending) return <Pending />;
  return children(query.data);
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export default function DepartmentsPage() {
  const { t } = useTranslation();
  const { accessToken, userId, userRole, isViewOnly, isLoading } = useAuthorized();
  const { proxyAdmin, internalUser } = departmentAccess(userRole, isViewOnly);
  const allowed = Boolean(accessToken && (proxyAdmin || internalUser));
  const [route, setRoute] = useQueryStates(departmentRoute, { history: "push" });
  const customerLabel = useId();
  const customerQuery = {
    queryKey: [...departmentKey(userId), proxyAdmin, "customers"],
    queryFn: ({ signal }: { signal: AbortSignal }) => loadDepartmentCustomers(signal),
    enabled: allowed,
    retry: false,
  } as const;
  const customers = useQuery(customerQuery);
  const content = () => {
    if (isLoading) return <Pending />;
    if (!allowed) return <ErrorState message={t("customerPortal.departments.notAuthorized")} />;
    return (
      <QueryContent query={customers}>
        {(options) => {
          const selected = options.find((customer) => customer.customer_org_id === route.org) ?? options[0];
          if (!selected) return <Empty>{t("customerPortal.departments.emptyCustomers")}</Empty>;
          return (
            <>
              <div className="max-w-sm space-y-2">
                <Label htmlFor={customerLabel}>{t("customerPortal.departments.customer")}</Label>
                <select
                  id={customerLabel}
                  className={SELECT_STYLE}
                  value={selected.customer_org_id}
                  onChange={(event) => void setRoute({ org: event.target.value, department: null, team: null })}
                >
                  {options.map((customer) => (
                    <option key={customer.customer_org_id} value={customer.customer_org_id}>
                      {customer.alias || customer.customer_org_id}
                    </option>
                  ))}
                </select>
              </div>
              <CustomerDepartments
                key={JSON.stringify([userId, proxyAdmin, selected.customer_org_id])}
                userId={userId}
                org={selected.customer_org_id}
                proxyAdmin={proxyAdmin}
                departmentParam={route.org === selected.customer_org_id ? route.department : null}
                teamParam={route.org === selected.customer_org_id ? route.team : null}
                select={(department, team) => void setRoute({ org: selected.customer_org_id, department, team })}
              />
            </>
          );
        }}
      </QueryContent>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1552px] space-y-6">
      <PageHeader>
        <PageHeaderTitle>
          <FolderTree />
          {t("customerPortal.departments.title")}
        </PageHeaderTitle>
      </PageHeader>
      {content()}
    </div>
  );
}

function CustomerDepartments({
  userId,
  org,
  proxyAdmin,
  departmentParam,
  teamParam,
  select,
}: {
  userId: string | null;
  org: string;
  proxyAdmin: boolean;
  departmentParam: string | null;
  teamParam: string | null;
  select: (department: string | null, team: string | null) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<DepartmentAction | null>(null);
  const base = [...departmentKey(userId), proxyAdmin, org];
  const departmentsQuery = useQuery({
    queryKey: [...base, "units"],
    queryFn: ({ signal }) => loadDepartments(org, signal),
    retry: false,
  });
  const teamsQuery = useQuery({
    queryKey: [...base, "teams"],
    queryFn: ({ signal }) => loadDepartmentTeams(org, signal),
    retry: false,
  });
  const departments = departmentsQuery.data ?? [];
  const tree = listDepartmentTree(departments);
  const department =
    departments.find((unit) => unit.org_unit_id === departmentParam) ??
    (proxyAdmin ? null : tree[0]?.department ?? null);
  const unit = department?.org_unit_id ?? null;
  const teams = teamsQuery.data ?? [];
  const visibleTeams = teams.filter((team) => team.org_unit_id === unit);
  const team = visibleTeams.find((item) => item.customer_team_id === teamParam);

  async function onSaved(result: Awaited<ReturnType<typeof saveDepartmentAction>>) {
    if (result.selectedDepartment !== undefined || result.selectedTeam !== undefined) {
      const selectedUnit = result.selectedDepartment === undefined ? unit : result.selectedDepartment;
      const selectedTeam = result.selectedTeam === undefined ? null : result.selectedTeam;
      select(selectedUnit ?? (proxyAdmin ? ROOT : null), selectedTeam);
    }
    setAction(null);
    toast.success(t("customerPortal.departments.updated"));
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: departmentKey(userId) }),
      queryClient.invalidateQueries({ queryKey: ["get", "/management/v1/customer_portal/limits"] }),
      queryClient.invalidateQueries({ queryKey: ["get", "/management/v1/customer_teams"] }),
      queryClient.invalidateQueries({ queryKey: ["get", "/management/v1/customer_members"] }),
      queryClient.invalidateQueries({ queryKey: ["customer-hierarchy"] }),
    ]);
  }

  if (departmentsQuery.isError) return <LoadError query={departmentsQuery} />;
  if (departmentsQuery.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("customerPortal.departments.loading")}
      </p>
    );
  }
  if (!department && !proxyAdmin) {
    return (
      <p className="rounded-lg border p-6 text-sm text-muted-foreground">
        {t("customerPortal.departments.emptyDepartments")}
      </p>
    );
  }
  const canMoveDepartment =
    department && (proxyAdmin || departments.some((unit) => unit.org_unit_id === department.parent_unit_id));
  const title = department?.name ?? t("customerPortal.departments.customerRoot");
  const chooseDepartment = (id: string) => {
    setAction(null);
    select(id, null);
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(13rem,18rem)_minmax(0,1fr)]">
      <nav className="min-w-0 rounded-lg border bg-card p-3" aria-label={t("customerPortal.departments.title")}>
        <ul className="space-y-0.5">
          {proxyAdmin && (
            <li>
              <Button
                type="button"
                variant={unit === null ? "secondary" : "ghost"}
                className="w-full justify-start"
                aria-current={unit === null ? "true" : undefined}
                onClick={() => chooseDepartment(ROOT)}
              >
                <Building2 aria-hidden="true" /> {t("customerPortal.departments.customerRoot")}
              </Button>
            </li>
          )}
          {tree.map(({ department: item, depth }) => (
            <li key={item.org_unit_id}>
              <Button
                type="button"
                variant={item.org_unit_id === unit ? "secondary" : "ghost"}
                className="w-full justify-start"
                aria-current={item.org_unit_id === unit ? "true" : undefined}
                onClick={() => chooseDepartment(item.org_unit_id)}
              >
                <FolderTree
                  aria-hidden="true"
                  style={{ marginInlineStart: Math.min(depth + Number(proxyAdmin), 6) * 10 }}
                />
                <span className="truncate" title={item.name}>
                  {item.name}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 space-y-4">
        <section className="space-y-4 rounded-lg border bg-card p-5" aria-label={title}>
          <DepartmentHeader
            title={title}
            department={department}
            canMove={Boolean(canMoveDepartment)}
            edit={setAction}
          />

          <div className="flex items-center justify-between gap-3 border-t pt-4">
            <h3 className="text-sm font-semibold">{t("customerPortal.hierarchy.teams")}</h3>
            {department && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setAction({ kind: "createTeam", department })}
              >
                <Plus aria-hidden="true" /> {t("customerPortal.departments.createTeam")}
              </Button>
            )}
          </div>
          <QueryContent query={teamsQuery}>
            {() => {
              if (!visibleTeams.length)
                return (
                  <Empty>
                    {t(
                      department
                        ? "customerPortal.departments.emptyTeams"
                        : "customerPortal.departments.emptyRootTeams",
                    )}
                  </Empty>
                );
              return (
                <DepartmentTeamRows
                  teams={visibleTeams}
                  activeTeam={team}
                  canPlace={departments.length > 0}
                  choose={(teamId) => select(unit, teamId)}
                  edit={setAction}
                />
              );
            }}
          </QueryContent>
          {!department && visibleTeams.length > 0 && (
            <p className="text-sm text-muted-foreground">{t("customerPortal.departments.rootTeamHint")}</p>
          )}
        </section>
        {unit && team && (
          <DepartmentRoster cacheKey={base} org={org} unit={unit} team={team} teams={teams} edit={setAction} />
        )}
        {department && proxyAdmin && (
          <DepartmentAdmins
            cacheKey={base}
            org={org}
            unit={department.org_unit_id}
            grant={() => setAction({ kind: "grant", department })}
            revoke={(id) => setAction({ kind: "revoke", department, userId: id })}
          />
        )}
      </div>
      {action && (
        <DepartmentActionDialog
          action={action}
          org={org}
          proxyAdmin={proxyAdmin}
          departments={departments}
          teams={teams}
          onClose={() => setAction(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function DepartmentHeader({
  title,
  department,
  canMove,
  edit,
}: {
  title: string;
  department: Department | null;
  canMove: boolean;
  edit: (action: DepartmentAction) => void;
}) {
  const { t } = useTranslation();
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="min-w-0 break-words text-lg font-semibold">{title}</h2>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => edit({ kind: "createDepartment", parent: department?.org_unit_id ?? null })}
        >
          <Plus aria-hidden="true" /> {t("customerPortal.departments.createDepartment")}
        </Button>
        {department && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => edit({ kind: "renameDepartment", department })}
            >
              {t("customerPortal.departments.renameDepartment")}
            </Button>
            {canMove && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => edit({ kind: "moveDepartment", department })}
              >
                {t("customerPortal.departments.moveDepartment")}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => edit({ kind: "deleteDepartment", department })}
            >
              {t("customerPortal.departments.deleteDepartment")}
            </Button>
          </>
        )}
      </div>
    </header>
  );
}

function DepartmentTeamRows({
  teams,
  activeTeam,
  canPlace,
  choose,
  edit,
}: {
  teams: readonly DepartmentTeam[];
  activeTeam?: DepartmentTeam;
  canPlace: boolean;
  choose: (teamId: string) => void;
  edit: (action: DepartmentAction) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="divide-y rounded-md border">
      {teams.map((item) => (
        <li
          key={item.customer_team_id}
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 p-2",
            item.customer_team_id === activeTeam?.customer_team_id && "bg-muted",
          )}
        >
          {item.org_unit_id ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-current={item === activeTeam ? "true" : undefined}
              onClick={() => choose(item.customer_team_id)}
            >
              <Users aria-hidden="true" /> {departmentTeamLabel(item)}
            </Button>
          ) : (
            <span className="px-2 text-sm font-medium">{departmentTeamLabel(item)}</span>
          )}
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canPlace}
              onClick={() => edit({ kind: "moveTeam", team: item })}
            >
              {t("customerPortal.departments.moveTeam")}
            </Button>
            {item.org_unit_id && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => edit({ kind: "renameTeam", team: item })}
                >
                  {t("customerPortal.departments.renameTeam")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => edit({ kind: "deleteTeam", team: item })}
                >
                  {t("customerPortal.departments.deleteTeam")}
                </Button>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function DepartmentRoster({
  cacheKey,
  org,
  unit,
  team,
  teams,
  edit,
}: {
  cacheKey: readonly unknown[];
  org: string;
  unit: string;
  team: DepartmentTeam;
  teams: readonly DepartmentTeam[];
  edit: (action: DepartmentAction) => void;
}) {
  const { t } = useTranslation();
  const { customer_team_id } = team;
  const members = useQuery({
    queryKey: [...cacheKey, "members", unit, customer_team_id],
    queryFn: ({ signal }) => loadDepartmentMembers(org, unit, customer_team_id, signal),
    retry: false,
  });
  const visibleTeamIds = new Set(teams.map((item) => item.customer_team_id));
  return (
    <section className="space-y-3 rounded-lg border bg-card p-5" aria-label={t("customerPortal.hierarchy.members")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{t("customerPortal.hierarchy.members")}</h3>
          <p className="text-sm text-muted-foreground">{departmentTeamLabel(team)}</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => edit({ kind: "createMember", team })}>
          <Plus aria-hidden="true" /> {t("customerPortal.departments.createMember")}
        </Button>
      </div>
      <QueryContent query={members}>
        {(data) => {
          if (!data.length) return <Empty>{t("customerPortal.departments.emptyMembers")}</Empty>;
          return (
            <ul className="divide-y rounded-md border">
              {data.map((member) => {
                const currentTeams = member.parent_team_ids;
                const membershipAction: DepartmentAction | null = currentTeams?.length
                  ? { kind: "memberTeams", member, team, currentTeams }
                  : null;
                return (
                  <li key={member.customer_member_id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <span className="break-all text-sm">{member.alias || member.customer_member_id}</span>
                    {currentTeams?.length && currentTeams.every((id) => visibleTeamIds.has(id)) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => membershipAction && edit(membershipAction)}
                      >
                        {t("customerPortal.departments.memberTeams")}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {t("customerPortal.departments.scopedMembership")}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          );
        }}
      </QueryContent>
    </section>
  );
}

function DepartmentAdmins({
  cacheKey,
  org,
  unit,
  grant,
  revoke,
}: {
  cacheKey: readonly unknown[];
  org: string;
  unit: string;
  grant: () => void;
  revoke: (id: string) => void;
}) {
  const { t } = useTranslation();
  const admins = useQuery({
    queryKey: [...cacheKey, "admins", unit],
    queryFn: ({ signal }) => loadDepartmentAdmins(org, unit, signal),
    retry: false,
  });
  return (
    <section className="space-y-3 rounded-lg border bg-card p-5" aria-label={t("customerPortal.departments.admins")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{t("customerPortal.departments.admins")}</h3>
          <p className="text-sm text-muted-foreground">{t("customerPortal.departments.adminsDescription")}</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={grant}>
          {t("customerPortal.departments.grant")}
        </Button>
      </div>
      <QueryContent query={admins}>
        {(data) => {
          if (!data.length) return <Empty>{t("customerPortal.departments.emptyAdmins")}</Empty>;
          return (
            <ul className="divide-y rounded-md border">
              {data.map((id) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="break-all font-mono text-sm">{id}</span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => revoke(id)}>
                    {t("customerPortal.departments.revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          );
        }}
      </QueryContent>
    </section>
  );
}

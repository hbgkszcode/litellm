"use client";

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { extractProxyErrorMessage } from "@/lib/http/client";
import { saveDepartmentAction, type Department, type DepartmentAction, type DepartmentTeam } from "./departmentApi";
import { departmentTeamLabel, isInDepartmentSubtree, listDepartmentTree, orderMemberTeams } from "./departmentTree";

const SELECT_STYLE =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

const ROOT = "root:";
const UNIT_PREFIX = "unit:";

const titleKeys = {
  createDepartment: "customerPortal.departments.createDepartment",
  renameDepartment: "customerPortal.departments.renameDepartment",
  moveDepartment: "customerPortal.departments.moveDepartment",
  deleteDepartment: "customerPortal.departments.deleteDepartment",
  createTeam: "customerPortal.departments.createTeam",
  renameTeam: "customerPortal.departments.renameTeam",
  moveTeam: "customerPortal.departments.moveTeam",
  deleteTeam: "customerPortal.departments.deleteTeam",
  createMember: "customerPortal.departments.createMember",
  memberTeams: "customerPortal.departments.memberTeams",
  grant: "customerPortal.departments.grant",
  revoke: "customerPortal.departments.revoke",
} as const;

type SaveResult = Awaited<ReturnType<typeof saveDepartmentAction>>;

function initialText(action: DepartmentAction) {
  if (action.kind === "renameDepartment") return action.department.name;
  if (action.kind === "renameTeam") return action.team.alias ?? "";
  return "";
}

const textLabels = {
  grant: "customerPortal.departments.userId",
  createMember: "customerPortal.departments.aliasOptional",
  createTeam: "customerPortal.departments.alias",
  renameTeam: "customerPortal.departments.alias",
} as const;

function textLabel(action: DepartmentAction) {
  switch (action.kind) {
    case "grant":
    case "createMember":
    case "createTeam":
    case "renameTeam":
      return textLabels[action.kind];
    default:
      return "customerPortal.departments.name";
  }
}

function Confirmation({ action }: { action: DepartmentAction }) {
  const { t } = useTranslation();
  switch (action.kind) {
    case "deleteDepartment":
      return <DialogDescription>{t("customerPortal.departments.deleteDepartmentDescription")}</DialogDescription>;
    case "deleteTeam":
      return <DialogDescription>{t("customerPortal.departments.deleteTeamDescription")}</DialogDescription>;
    case "revoke":
      return (
        <DialogDescription>
          {t("customerPortal.departments.revokeDescription", { userId: action.userId })}
        </DialogDescription>
      );
    default:
      return null;
  }
}

function moveOptions(
  action: DepartmentAction,
  departments: readonly Department[],
  byId: ReadonlyMap<string, Department>,
  proxyAdmin: boolean,
) {
  const destinations = listDepartmentTree(departments).filter(({ department }) => {
    if (action.kind === "moveDepartment") {
      return (
        department.org_unit_id !== action.department.parent_unit_id &&
        !isInDepartmentSubtree(department, action.department.org_unit_id, byId)
      );
    }
    return action.kind === "moveTeam" && department.org_unit_id !== action.team.org_unit_id;
  });
  const currentParent = action.kind === "moveTeam" ? action.team.org_unit_id : null;
  const departmentParent = action.kind === "moveDepartment" ? action.department.parent_unit_id : null;
  const rootAvailable = proxyAdmin && Boolean(currentParent || departmentParent);
  return { destinations, rootAvailable };
}

export default function DepartmentActionDialog({
  action,
  org,
  proxyAdmin,
  departments,
  teams,
  onClose,
  onSaved,
}: {
  action: DepartmentAction;
  org: string;
  proxyAdmin: boolean;
  departments: readonly Department[];
  teams: readonly DepartmentTeam[];
  onClose: () => void;
  onSaved: (result: SaveResult) => Promise<void>;
}) {
  const { t } = useTranslation();
  const fieldId = useId();
  const [text, setText] = useState(() => initialText(action));
  const [destination, setDestination] = useState("");
  const [teamIds, setTeamIds] = useState<readonly string[]>(action.kind === "memberTeams" ? action.currentTeams : []);
  const [primary, setPrimary] = useState(teamIds[0] ?? "");
  const mutation = useMutation({
    mutationFn: () =>
      saveDepartmentAction(org, action, {
        text: text.trim(),
        destination: destination === ROOT ? null : destination.slice(UNIT_PREFIX.length),
        teamIds: orderMemberTeams(teamIds, primary),
      }),
    onSuccess: onSaved,
  });
  const moving = action.kind === "moveDepartment" || action.kind === "moveTeam";
  const deleting = action.kind === "deleteDepartment" || action.kind === "deleteTeam" || action.kind === "revoke";
  const usesText = !moving && !deleting && action.kind !== "memberTeams";
  const textRequired = usesText && action.kind !== "createMember";
  const byId = new Map(departments.map((department) => [department.org_unit_id, department]));
  const { destinations, rootAvailable } = moveOptions(action, departments, byId, proxyAdmin);
  const incompleteText = textRequired && !text.trim();
  const incompleteMove = moving && !destination;
  const invalidMemberships = action.kind === "memberTeams" && (!primary || teamIds.length > 100);
  const invalid = incompleteText || incompleteMove || invalidMemberships;

  function toggleTeam(id: string, checked: boolean) {
    const next = checked ? [...teamIds, id] : teamIds.filter((item) => item !== id);
    setTeamIds(next);
    if (!next.includes(primary)) setPrimary(next[0] ?? "");
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent showCloseButton={!mutation.isPending} className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(titleKeys[action.kind])}</DialogTitle>
          <Confirmation action={action} />
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending && !invalid) mutation.mutate();
          }}
        >
          {usesText && (
            <div className="space-y-2">
              <Label htmlFor={fieldId}>{t(textLabel(action))}</Label>
              <Input
                id={fieldId}
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={action.kind === "grant" ? undefined : 200}
                required={textRequired}
              />
            </div>
          )}
          {moving && (
            <div className="space-y-2">
              <Label htmlFor={fieldId}>{t("customerPortal.departments.destination")}</Label>
              <select
                id={fieldId}
                className={SELECT_STYLE}
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                required
              >
                <option value="">{t("customerPortal.departments.selectDestination")}</option>
                {rootAvailable && <option value={ROOT}>{t("customerPortal.departments.customerRoot")}</option>}
                {destinations.map(({ department, depth }) => (
                  <option key={department.org_unit_id} value={UNIT_PREFIX + department.org_unit_id}>
                    {"  ".repeat(Math.min(depth, 12)) + department.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {action.kind === "memberTeams" && (
            <MembershipFields
              fieldId={fieldId}
              teams={teams}
              byId={byId}
              teamIds={teamIds}
              primary={primary}
              toggleTeam={toggleTeam}
              setPrimary={setPrimary}
            />
          )}
          {mutation.isError && (
            <p role="alert" className="text-sm text-destructive">
              {extractProxyErrorMessage(mutation.error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
              {t("customerPortal.departments.cancel")}
            </Button>
            <Button
              type="submit"
              variant={deleting ? "destructive" : "default"}
              disabled={mutation.isPending || invalid}
            >
              {mutation.isPending
                ? t("customerPortal.departments.saving")
                : t(deleting ? "customerPortal.departments.confirm" : "customerPortal.departments.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MembershipFields({
  fieldId,
  teams,
  byId,
  teamIds,
  primary,
  toggleTeam,
  setPrimary,
}: {
  fieldId: string;
  teams: readonly DepartmentTeam[];
  byId: ReadonlyMap<string, Department>;
  teamIds: readonly string[];
  primary: string;
  toggleTeam: (id: string, checked: boolean) => void;
  setPrimary: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t("customerPortal.departments.teamMemberships")}</legend>
        <div className="max-h-52 space-y-2 overflow-auto rounded-md border p-3">
          {teams.map((team) => (
            <label key={team.customer_team_id} className="flex items-center gap-2">
              <Checkbox
                checked={teamIds.includes(team.customer_team_id)}
                onCheckedChange={(checked) => toggleTeam(team.customer_team_id, checked === true)}
              />
              <span className="break-all">{departmentTeamLabel(team)}</span>
              <span className="text-xs text-muted-foreground">
                {team.org_unit_id ? byId.get(team.org_unit_id)?.name : t("customerPortal.departments.customerRoot")}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor={fieldId}>{t("customerPortal.departments.primaryTeam")}</Label>
        <select
          id={fieldId}
          className={SELECT_STYLE}
          value={primary}
          onChange={(event) => setPrimary(event.target.value)}
          disabled={!teamIds.length}
        >
          {teams
            .filter((team) => teamIds.includes(team.customer_team_id))
            .map((team) => (
              <option key={team.customer_team_id} value={team.customer_team_id}>
                {departmentTeamLabel(team)}
              </option>
            ))}
        </select>
      </div>
    </>
  );
}

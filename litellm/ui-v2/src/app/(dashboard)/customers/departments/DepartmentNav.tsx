import { Building2 } from "lucide-react";
import type { MenuItem, MenuVisibilityContext } from "@/components/LeftNav";
import { departmentAccess, useDepartmentGrant } from "./departmentApi";

export const departmentsMenuItem: MenuItem = {
  key: "customer-departments",
  page: "customers/departments",
  label: "customerPortal.departments.title",
  icon: <Building2 className="size-4 shrink-0" />,
};

export function departmentNavVisible(context: MenuVisibilityContext) {
  const access = departmentAccess(context.userRole, context.isViewOnly);
  return access.proxyAdmin || (access.internalUser && context.hasDepartmentGrant === true);
}

export function useDepartmentNav(
  userId: string | null,
  accessToken: string | null,
  userRole: string,
  isViewOnly: boolean,
) {
  const role = departmentAccess(userRole, isViewOnly);
  return useDepartmentGrant(userId, Boolean(accessToken && userId && role.internalUser));
}

const CUSTOMER_SUBPAGES = ["customers/settings", "customers/access", "customers/departments"] as const;

export function customerSubpage(pathname: string) {
  const normalized = pathname.replace(/\/$/, "");
  return CUSTOMER_SUBPAGES.find((page) => normalized.endsWith(`/${page}`));
}

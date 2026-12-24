import { createSerializer, parseAsString } from "nuqs";
import { uiHref } from "@/utils/uiHref";

export const departmentRoute = { org: parseAsString, department: parseAsString, team: parseAsString };
const serializeDepartments = createSerializer(departmentRoute);

export function departmentsHref(org: string) {
  return serializeDepartments(uiHref("customers/departments"), { org });
}

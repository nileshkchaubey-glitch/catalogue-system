import type { Customer, Workspace } from "../src/model";

export function isCustomerArchived(customer: Customer | undefined): boolean;
export function validCustomerArchive(customer: Customer): boolean;
export function changeCustomerArchive(workspace: Workspace, id: string, action: "archive" | "restore", now: string): Workspace;

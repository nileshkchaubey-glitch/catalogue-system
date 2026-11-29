import type { Workspace } from "../src/model";

type RecordKind = "settings" | "family" | "variant" | "customer" | "draft" | "snapshot" | "extraction";
type WorkspaceRow = { kind: RecordKind; id: string; parent: string | null; position: number; value: object };
export type RecordChange = WorkspaceRow | { kind: RecordKind; id: string; remove: true };
export function sameValue(a: unknown, b: unknown): boolean;
export function workspaceRecords(workspace: Workspace): WorkspaceRow[];
export function recordChanges(previous: Workspace, next: Workspace): RecordChange[];
export function applyRecordChanges(workspace: Workspace, changes: unknown): Workspace;

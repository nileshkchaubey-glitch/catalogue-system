import type { Workspace } from "../src/model";
export type ProposalField = {
  value: string | null;
  evidence: { url: string | null; page: string | null; date: string | null }[];
};
export type Proposal = {
  schemaVersion: 1;
  kind: "catalogue-ai-proposal";
  proposalId: string;
  workspaceRevision: string;
  operations: { id: string; type: string; fields: Record<string, ProposalField>; familyId?: string; variantId?: string }[];
};
export type ReviewRow = {
  id: string; type: string; category: string | null; selected: boolean;
  product?: string; familyId?: string; variantId?: string; fields?: Record<string, ProposalField>;
  before?: Record<string, string | string[] | null> | null;
  after?: Record<string, string | string[] | null>;
  issue?: string; warning?: string;
};
export const maxProposalBytes: number;
export const evidenceUrlGuidance: string;
export function durableEvidenceUrl(url: unknown): boolean;
export function validProposal(value: unknown): value is Proposal;
export function parseProposal(source: string): Proposal;
export function planProposal(workspace: Workspace, proposal: Proposal, selectedIds: string[]): {
  workspace: Workspace; review: ReviewRow[];
};

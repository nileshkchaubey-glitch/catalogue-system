import { evidenceUrlGuidance, maxProposalBytes, planProposal, validProposal } from "../shared/ai-exchange.mjs";
import { recordChanges } from "../shared/workspace-records.mjs";
import { valid } from "./worker.mjs";
import { catalogueRpc, readBody, sha256Hex, supabaseWorkspace, uuid } from "./supabase.mjs";

const headers = { "Cache-Control": "no-store" };
const reply = (value, status = 200) => Response.json(value, { status, headers });
const fail = (error, status) => reply({ error }, status);
const exact = (value, fields) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

export async function manageAIExchange(request, supabase, owner, token, writeKey) {
  async function transaction(command, args, absentStatus = 404) {
    const response = await catalogueRpc(supabase, token, "manage_catalogue_ai_exchange", { command, args }, writeKey);
    if (response.ok) {
      const value = await response.json();
      if (value !== null) return reply(value);
      if (command === "replay") return absentStatus === 404 ? fail("No matching application receipt was found.", 404) :
        fail("The workspace changed. Export fresh context before applying new operations.", 409);
      return fail("Proposal is unavailable.", 404);
    }
    const { code } = await response.json().catch(() => ({}));
    if (code === "PT409" || code === "40001") return fail(command === "replay" ?
      "A receipt exists for this proposal ID with different proposal content or selected operations." :
      "The workspace or proposal changed. Review the current workspace before retrying.", 409);
    if (code === "23514") return fail("The proposal could not be reconciled with private catalogue records.", 422);
    if (code === "42501") return fail("An active catalogue owner is required.", 403);
    throw Error("AI Exchange transaction unavailable");
  }

  if (request.method === "GET") {
    const id = new URL(request.url).searchParams.get("batch");
    if (id === null) return transaction("history", {});
    return uuid(id) ? transaction("inspect", { id }) : fail("Invalid proposal identity.", 400);
  }
  if (request.method !== "POST") return fail("Method unavailable.", 405);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return fail("Use JSON.", 400);
  const bytes = await readBody(request.body, maxProposalBytes + 12_000);
  if (!bytes) return fail("The proposal is too large.", 413);
  let data;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { return fail("Enter valid proposal JSON.", 400); }

  if (exact(data, ["action", "proposalId", "revision"]) && data.action === "reverse" &&
      uuid(data.proposalId) && uuid(data.revision))
    return transaction("reverse", { id: data.proposalId, revision: data.revision });

  if (!exact(data, ["action", "proposal", "selectedIds"]) || !["apply", "replay"].includes(data.action))
    return fail("Choose a supported proposal action.", 422);
  if (!validProposal(data.proposal)) return fail("Use a version 1 catalogue AI proposal with supported fields and source evidence. " + evidenceUrlGuidance, 422);
  if (!Array.isArray(data.selectedIds) || !data.selectedIds.length || data.selectedIds.length > data.proposal.operations.length ||
      new Set(data.selectedIds).size !== data.selectedIds.length ||
      data.selectedIds.some(id => !data.proposal.operations.some(op => op.id === id)))
    return fail("Choose valid operations from a version 1 proposal.", 422);

  const { proposal, selectedIds } = data;
  const encoder = new TextEncoder();
  if (encoder.encode(JSON.stringify(proposal)).length > maxProposalBytes) return fail("The proposal is too large.", 413);
  const digest = await sha256Hex(encoder.encode(JSON.stringify(canonical({ proposal, selectedIds: [...selectedIds].sort() }))));
  const claim = { id: proposal.proposalId, digest, revision: proposal.workspaceRevision };
  if (data.action === "replay") return transaction("replay", claim);
  const current = await supabaseWorkspace(supabase, owner, token, valid, undefined, true).get("");
  if (!current?.active) return fail("Save a catalogue record before applying a proposal.", 409);
  if (current.etag !== proposal.workspaceRevision) return transaction("replay", claim, 409);

  const before = await current.json();
  const plan = planProposal(before, proposal, selectedIds);
  const reviewed = plan.review.filter(row => row.selected);
  if (reviewed.some(row => row.issue) || !valid(plan.workspace)) return fail("Review conflicting or incomplete operations before applying.", 422);
  const changes = recordChanges(before, plan.workspace);
  const inverse = recordChanges(plan.workspace, before);
  if (changes.length > 1_000 || inverse.length > 1_000) return fail("Choose a smaller set of operations.", 422);
  return transaction("apply", { ...claim, changes, inverse, review: reviewed });
}

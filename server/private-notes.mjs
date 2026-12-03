import { catalogueRpc, readBody, uuid } from "./supabase.mjs";
import { validNoteDocument, validNotes } from "../shared/private-notes.mjs";

const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function managePrivateNotes(request, supabase, token, writeKey) {
  let args = { expected_revision: null, new_revision: null, notes_document: null };
  if (request.method === "PUT") {
    if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
      return reply({ error: "Invalid note request." }, 415);
    const bytes = await readBody(request.body, 192 * 1024);
    if (!bytes) return reply({ error: "The notes are too large." }, 413);
    let input;
    try {
      input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return reply({ error: "Invalid note request." }, 400);
    }
    if (!input || Object.keys(input).length !== 3 ||
        (input.expectedRevision !== null && !uuid(input.expectedRevision)) ||
        !uuid(input.newRevision) || input.newRevision === input.expectedRevision || !validNotes(input.notes))
      return reply({ error: "Check note lengths and the number of notes." }, 422);
    args = { expected_revision: input.expectedRevision, new_revision: input.newRevision, notes_document: input.notes };
  } else if (request.method !== "GET") {
    return reply({ error: "Method unavailable." }, 405);
  }
  const response = await catalogueRpc(supabase, token, "manage_catalogue_private_notes", args, writeKey);
  if ([401, 403].includes(response.status)) return reply({ error: "Check your owner session." }, response.status);
  if (!response.ok) return reply({ error: "Synced notes are temporarily unavailable." }, 503);
  const body = await response.json();
  if (!validNoteDocument(body)) return reply({ error: "Synced notes are temporarily unavailable." }, 503);
  return reply({ revision: body.revision, notes: body.notes }, args.new_revision && body.revision !== args.new_revision ? 409 : 200);
}

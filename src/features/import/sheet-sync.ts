// Two-way bridge with the owner's own Google Sheet (Apps Script web app in tools/google-sheet).
// The app stays the source of truth: "Send to Google Sheet" replaces the Sheet's Products tab,
// "Get updates from Google Sheet" reads the rows back into the normal sheet-import review, and
// nothing is saved until the owner confirms. Purchase prices, private notes and photos never go
// to the Sheet. Each row carries a "Row check" so edits made in the app after the Sheet was sent
// are caught for review instead of being overwritten.
import type { Family, Variant, Workspace } from "../../model.ts";
import { buyerPhoto, needsReadyReview } from "../../../shared/ready-gate.mjs";
import { sellingUnits } from "../../../shared/units.mjs";
import { stockStatuses } from "../../../shared/packing.mjs";

// Editable columns, in Sheet order. Header names match the import aliases in sheet-import.ts.
export const syncEditableHeaders = ["Product name", "Size", "Brand", "Unit", "Selling price", "MRP", "Items per Pack", "Packs per Carton",
  "Minimum order", "Minimum order unit", "Lid included", "Stock status", "Category", "Department", "SKU"] as const;
export const syncHeaders = ["Status", ...syncEditableHeaders, "Has photo", "Product ID", "Variant ID", "Row check"];

function departmentOf(workspace: Workspace, category: string) {
  return Object.entries(workspace.departments).find(([, list]) => list.includes(category))?.[0] ?? "";
}

// The values the Sheet shows for one size, in syncEditableHeaders order.
export function editableValues(workspace: Workspace, family: Family, v: Variant): string[] {
  return [family.name, v.variant, v.brand ?? "", v.unit, v.rate, v.mrp ?? "", v.itemsPerPack?.toString() ?? "", v.packsPerCarton?.toString() ?? "",
    v.minOrder?.toString() ?? "", v.minOrderUnit ?? "", v.lidIncluded === undefined ? "" : v.lidIncluded ? "Yes" : "No", v.stockStatus ?? "",
    family.category, departmentOf(workspace, family.category), v.sku ?? ""];
}

// Short fingerprint of the editable values (FNV-1a). Numbers are compared by value so "120" and "120.00" match.
export function rowCheck(values: string[]): string {
  const text = values.map(s => { const n = String(s).trim(); return /^-?\d+(\.\d+)?$/.test(n) ? String(Number(n)) : n; }).join("\u001f");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

export function sizeStatus(family: Family, v: Variant) {
  return needsReadyReview(family, v) ? "Needs review" : v.ready ? "Ready" : "Draft";
}

// Header plus one row per size, sorted by department order, category, product and size.
export function syncRows(workspace: Workspace): string[][] {
  const order = workspace.departmentOrder ?? Object.keys(workspace.departments);
  const rank = (f: Family) => { const d = departmentOf(workspace, f.category); return [order.indexOf(d), (workspace.departments[d] ?? []).indexOf(f.category)]; };
  const families = [...workspace.families].sort((a, b) => {
    const [ad, ac] = rank(a), [bd, bc] = rank(b);
    return ad - bd || ac - bc || a.name.localeCompare(b.name);
  });
  return [syncHeaders, ...families.flatMap(f => f.variants.map(v => {
    const values = editableValues(workspace, f, v);
    return [sizeStatus(f, v), ...values, buyerPhoto(f, v).photo ? "Yes" : "No", f.id, v.id, rowCheck(values)];
  }))];
}

// Dropdown lists for the Sheet.
export function syncLists(workspace: Workspace) {
  const order = workspace.departmentOrder ?? Object.keys(workspace.departments);
  return { departments: order.map(d => [d, workspace.departments[d] ?? []] as [string, string[]]), units: [...sellingUnits], stock: [...stockStatuses] };
}

// ---- Connection (stored only on this device) ----
export type SheetConnection = { url: string; key: string };
const storageKey = "catalogue.googleSheet";
const urlPattern = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;

// The Sheet menu "Catalogue Studio > Show connection code" gives "<web app URL>#key=<key>".
export function parseConnectionCode(code: string): SheetConnection {
  const [url = "", hash = ""] = code.trim().split("#");
  const key = new URLSearchParams(hash).get("key") ?? "";
  if (/\/dev$/.test(url)) throw Error("This is a test (/dev) link. In Apps Script use Deploy > Manage deployments and copy the Web app URL that ends in /exec.");
  if (!urlPattern.test(url)) throw Error("Paste the connection code from the Sheet menu Catalogue Studio > Show connection code.");
  if (!/^[a-f0-9]{48,}$/.test(key)) throw Error("The connection code has no key. Copy the full code from the Sheet menu.");
  return { url, key };
}
export function loadConnection(): SheetConnection | null {
  try { const raw = localStorage.getItem(storageKey); return raw ? parseConnectionCode(raw) : null; } catch { return null; }
}
export function saveConnection(code: string | null) {
  try { if (code) localStorage.setItem(storageKey, code.trim()); else localStorage.removeItem(storageKey); } catch { /* storage blocked: connection lasts this visit only */ }
}

// ---- Transport: plain-text POST avoids a CORS preflight; Apps Script answers through a redirect. ----
type Reply = { ok: boolean; error?: string; pending?: number; written?: number; rows?: unknown[][]; sentAt?: string };
async function call(connection: SheetConnection, body: Record<string, unknown>, fetcher: typeof fetch = fetch): Promise<Reply> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 60_000);
  try {
    const response = await fetcher(connection.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...body, key: connection.key }), redirect: "follow", signal: abort.signal });
    const text = await response.text();
    let reply: Reply;
    try { reply = JSON.parse(text); } catch { throw Error("The Sheet did not answer. Check that the web app is deployed with access: Anyone."); }
    if (!reply.ok && !reply.pending) throw Error(reply.error || "The Sheet refused the request.");
    return reply;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw Error("The Sheet took too long to answer. Try again.");
    if (error instanceof TypeError) throw Error("Could not reach the Sheet. Check the internet connection and the connection code.");
    throw error;
  } finally { clearTimeout(timer); }
}

export async function sendToSheet(connection: SheetConnection, workspace: Workspace, force: boolean, fetcher?: typeof fetch) {
  const rows = syncRows(workspace);
  const reply = await call(connection, { action: "write", rows, lists: syncLists(workspace), force }, fetcher);
  return reply.pending && !reply.ok ? { pending: reply.pending } : { written: reply.written ?? rows.length - 1 };
}

export async function readSheet(connection: SheetConnection, fetcher?: typeof fetch): Promise<unknown[][]> {
  const reply = await call(connection, { action: "read" }, fetcher);
  if (!Array.isArray(reply.rows) || !Array.isArray(reply.rows[0])) throw Error("The Products tab is empty. Send to Google Sheet first.");
  if (reply.rows.length > 2001) throw Error("The Sheet has more than 2,000 rows. Get updates in smaller parts.");
  return reply.rows;
}

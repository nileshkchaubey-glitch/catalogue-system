// Offline operator tool. No route, credentials, SDK dependency or CLI delete switch.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { uuid } from "../server/supabase.mjs";

const bucket = "catalogue-media";
const grace = 7 * 86400_000;
const signature = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function validate(receipts) {
  if (!Array.isArray(receipts) || !receipts.length) throw Error("Expected failed size upload receipts.");
  for (const r of receipts) {
    if (!uuid(r?.profileId) || r.profileId !== receipts[0].profileId || r.created !== true ||
        typeof r.variantId !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(r.variantId) ||
        typeof r.photo !== "string" || !/^\/api\/photos\/[a-f0-9]{64}$/.test(r.photo) ||
        typeof r.uploadedAt !== "string" || !Number.isFinite(Date.parse(r.uploadedAt)))
      throw Error("Invalid or mixed-owner receipt.");
  }
}

// Query one digest at a time. Never fetch customer data or record contents.
// Read every application table, including older documents, archived rows, quotes,
// recovery payloads and buyer shares. Search keys AND values, not just cover fields.
export function scanDatabase(receipt, run = execFileSync) {
  validate([receipt]);
  const hash = receipt.photo.slice(-64);
  const relations = `from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where (n.nspname='public' or n.nspname like 'catalog%') and c.relkind in ('r','p','m','f')`;
  const input = String.raw`
begin isolation level repeatable read read only;
set local search_path=pg_catalog;
set local row_security=off;
set local statement_timeout='30s';
select json_build_object(
  'expected', (select count(*) ${relations}),
  'scannedAt', now(),
  'private', (select not b.public from storage.buckets b where b.id='${bucket}'),
  'owner', (select owner_id from public.business_profiles where id='${receipt.profileId}'),
  'objects', (select json_agg(json_build_object(
    'id',o.id,'name',o.name,'owner',o.owner_id,'createdAt',o.created_at,'updatedAt',o.updated_at
  )) from storage.objects o where o.bucket_id='${bucket}' and strpos(lower(o.name),'${hash}')>0)
);
select format(
  'select json_build_object(''source'',%L,''used'',exists(select 1 from %I.%I t where strpos(lower(to_jsonb(t)::text),%L)>0))',
  n.nspname || '.' || c.relname,n.nspname,c.relname,'${hash}'
) ${relations} order by 1
\gexec
commit;
`;
  const lines = run("psql", ["-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1"], {
    encoding:"utf8", input, timeout:120_000, stdio:["pipe","pipe","pipe"],
  }).trim().split(/\r?\n/).map(line => JSON.parse(line));
  const [meta,...checks] = lines;
  if (!checks.length || checks.length !== meta.expected ||
      new Set(checks.map(c => c.source)).size !== checks.length ||
      checks.some(c => typeof c.used !== "boolean" || !c.source) ||
      !checks.some(c => c.source === "public.catalogue_workspaces") ||
      !checks.some(c => /share/i.test(c.source)) ||
      !checks.some(c => /variant|record/i.test(c.source)))
    throw Error("Incomplete application inventory.");
  return {...meta, checks};
}

function inspect(receipts, index, scan) {
  const r = receipts[index];
  const hash = r.photo.slice(-64);
  const hold = reason => ({index, status:"hold", reason});
  if (receipts.filter(item => item.photo === r.photo).length !== 1) return hold("shared receipt");
  const {private: locked, owner, objects, checks, scannedAt} = scan(r);
  if (locked !== true || !uuid(owner)) return hold("unverified private owner");
  if (checks.some(c => c.used)) return hold("referenced");
  if (objects?.length !== 1) return hold("missing or shared object");
  const [o] = objects;
  if (!uuid(o.id) || o.owner !== owner || o.name !== owner + "/" + hash + ".jpg")
    return hold("object identity mismatch");
  const at = Date.parse(r.uploadedAt);
  const created = Date.parse(o.createdAt);
  const updated = Date.parse(o.updatedAt);
  const now = Date.parse(scannedAt);
  if (![created,updated,now].every(Number.isFinite) ||
      Math.abs(at - created) > 5 * 60_000 || Math.abs(updated - created) > 60_000 ||
      now - Math.max(at, created, updated) < grace) return hold("recent or mismatched timestamps");
  return {index, status:"review", fingerprint:signature([r,owner,o,checks])};
}

export function dryRun(receipts, scan = scanDatabase) {
  validate(receipts);
  return receipts.map((_, index) => inspect(receipts, index, scan));
}

// Only an independent operator can provide this critical section. It must cover
// all writers from before the fresh inventory until the Storage API responds.
// A browser, a stale report or a workspace revision cannot provide this fence.
export async function removeReviewed(receipts, report, maintenance) {
  validate(receipts);
  if (!report?.fingerprint || report.status !== "review" || !Number.isSafeInteger(report.index) ||
      !receipts[report.index] || typeof maintenance?.withExclusiveWriters !== "function")
    throw Error("Requires a reviewed dry run and exclusive maintenance.");
  const r = receipts[report.index];
  return maintenance.withExclusiveWriters(async lock => {
    if (lock.profileId !== r.profileId || lock.approved !== report.fingerprint ||
        lock.activeSaves !== 0 || lock.drained !== true || lock.complete !== true)
      throw Error("Approval, inventory or writer exclusion unavailable.");
    for (const field of ["saved","archived","quotes","shares","recovery","inFlight","other"]) {
      const inventory = lock.references?.[field];
      if (!Array.isArray(inventory) || inventory.some(ref => typeof ref !== "string" ||
          !/^[a-f0-9]{64}$/.test(ref) || r.photo.endsWith(ref)))
        throw Error("External references unknown or still in use.");
    }
    const latest = scanDatabase(r, lock.psql);
    if (latest.owner !== lock.ownerId) throw Error("Owner mismatch.");
    const current = inspect(receipts, report.index, () => latest);
    if (current.fingerprint !== report.fingerprint || await lock.stillExclusive() !== true)
      throw Error("Inventory changed or writer exclusion lost.");
    const path = latest.objects[0].name;
    if (!uuid(lock.ownerId) || lock.privateBucket !== bucket) throw Error("Invalid storage scope.");
    const {data,error} = await lock.storage.from(bucket).remove([path]);
    if (error || data?.length !== 1 || data[0].name !== path)
      throw Error("Removal unconfirmed. Stop and repeat the dry run.");
    return {index:report.index,status:"removed"};
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3 || process.argv[2].startsWith("-")) throw Error();
    const report = dryRun(JSON.parse(readFileSync(process.argv[2],"utf8")));
    console.log(JSON.stringify({mode:"dry-run",report},null,2));
  } catch {
    console.error("Dry run stopped. Verify the receipt file, psql access and full reference inventory.");
    process.exitCode = 1;
  }
}

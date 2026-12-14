import test from "node:test";
import assert from "node:assert/strict";
import { dryRun, removeReviewed, scanDatabase } from "../scripts/cleanup-size-photos.mjs";

const owner = "10000000-0000-4000-8000-000000000001";
const profileId = "20000000-0000-4000-8000-000000000001";
const hash = "a".repeat(64);
const uploadedAt = "2026-12-01T00:00:00.000Z";
const failed = {profileId, variantId:"small-blue", photo:"/api/photos/"+hash, uploadedAt, created:true};
const obj = {id:"30000000-0000-4000-8000-000000000001",name:owner+"/"+hash+".jpg",owner,
  createdAt:uploadedAt,updatedAt:uploadedAt};
const sources = ["public.catalogue_workspaces","catalogue_private.catalogue_records",
  "public.catalogue_buyer_shares","public.quotes","public.catalogue_workspace_imports"];
const dump = (rows={}, meta={}) => [
  {private:true,owner,objects:[obj],expected:sources.length,scannedAt:"2026-12-12T00:00:00Z",...meta},
  ...sources.map(source=>({source,used:JSON.stringify(rows[source]??[]).includes(hash)}))
].map(item=>JSON.stringify(item)).join("\n");
const scan = (rows, meta) => r => scanDatabase(r, () => dump(rows,meta));
const [review] = dryRun([failed], scan());

function offline(overrides={}) {
  const calls = [];
  const storage = {from: bucket => ({remove: async paths => {
    calls.push([bucket,paths]);
    return {data:paths.map(name=>({name}))};
  }})};
  return {calls, withExclusiveWriters: fn => fn({
    storage, profileId, ownerId:owner, privateBucket:"catalogue-media", approved:review.fingerprint,
    activeSaves:0, drained:true, complete:true, psql:() => dump(),
    references:{saved:[],archived:[],quotes:[],shares:[],recovery:[],inFlight:[],other:[]},
    stillExclusive:async()=>true,...overrides,
  })};
}

test("cleanup dry run is read-only, owner-scoped and rejects missing inventory", () => {
  const [result] = dryRun([failed], r=>scanDatabase(r,(bin,args,{input})=>{
    assert.equal(bin,"psql");
    assert.match(input,/repeatable read read only/);
    assert.match(input,/row_security=off/);
    assert.match(input,/to_jsonb\(t\)::text/);
    assert.doesNotMatch(input,/\b(delete|insert|update|truncate)\b/i);
    return dump();
  }));
  assert.equal(result.status,"review");
  assert.ok(!JSON.stringify(result).includes(owner));
  assert.throws(()=>dryRun([failed],scan({}, {expected:100})),/Incomplete/);
  assert.throws(()=>dryRun([{...failed,photo:"/api/photos/../bad"}],scan()),/Invalid/);
  assert.throws(()=>dryRun([{...failed,created:false}],scan()),/Invalid/);
  assert.throws(()=>dryRun([failed,{...failed,profileId:owner}],scan()),/Invalid/);
});

test("holds shared hashes, stale identities, recent bytes and all database references", () => {
  for (const source of sources) {
    const rows = {[source]:[{archived:true,metadata:{[failed.photo]:true}}]};
    assert.equal(dryRun([failed],scan(rows))[0].reason,"referenced");
  }
  for (const meta of [{private:false},{owner:profileId},{objects:null},{objects:[obj,obj]},
    {objects:[{...obj,name:"other/"+hash+".jpg"}]},{scannedAt:uploadedAt},
    {objects:[{...obj,createdAt:"2026-11-30T23:00:00Z"}]}])
    assert.equal(dryRun([failed],scan({},meta))[0].status,"hold");
  assert.ok(dryRun([failed,{...failed,variantId:"large-green"}],scan()).every(item=>item.status==="hold"));
});

test("cleanup fails closed without reviewed evidence, full reference inventory or a drained writer fence",async()=>{
  await assert.rejects(removeReviewed([failed],review),/maintenance/);
  for (const overrides of [{activeSaves:1},{drained:false},{complete:false},{approved:"different"},
    {profileId:owner},{ownerId:profileId},{privateBucket:"other"},{stillExclusive:()=>false},
    {references:{}},{psql:()=>dump({[sources[2]]:[failed.photo]})},
    {psql:()=>dump({},{objects:[{...obj,id:profileId}]})}]) {
    const adapter = offline(overrides);
    await assert.rejects(removeReviewed([failed],review,adapter));
    assert.deepEqual(adapter.calls,[]);
  }
  for (const section of ["saved","archived","quotes","shares","recovery","inFlight","other"]) {
    const adapter = offline();
    const run = adapter.withExclusiveWriters;
    adapter.withExclusiveWriters = fn=>run(lock=>{
      lock.references[section].push(hash);
      return fn(lock);
    });
    await assert.rejects(removeReviewed([failed],review,adapter),/External/);
    assert.deepEqual(adapter.calls,[]);
  }
});

test("only the approved owner object reaches the mock Storage API, and ambiguity stops removal",async()=>{
  const adapter=offline();
  assert.equal((await removeReviewed([failed],review,adapter)).status,"removed");
  assert.deepEqual(adapter.calls,[["catalogue-media",[obj.name]]]);
  const storage={from:()=>({remove:async()=>({data:[]})})};
  await assert.rejects(removeReviewed([failed],review,offline({storage})),/unconfirmed/);
});

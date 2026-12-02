// Local-only workerd acceptance; no credentials, upstream requests or cloud binding.
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Miniflare} from "miniflare";
import {quotaClient} from "../../server/ai-quota.mjs";
const dir=await mkdtemp(join(tmpdir(),"catalogue-quota-test-"));
const source=await readFile(new URL("../../server/ai-quota.mjs",import.meta.url),"utf8");
const script=source+'\nexport default {fetch(){return new Response("Unavailable",{status:404})}};';
let runtime;
const start=()=>new Miniflare({modules:true,script,compatibilityDate:"2026-05-01",host:"127.0.0.1",port:0,
 durableObjects:{CATALOGUE_AI_QUOTA:{className:"CatalogueAIQuota",useSQLite:true}},durableObjectsPersist:dir});
const base={owner:"synthetic-owner",profileId:"gemini-test",provider:"gemini",requestId:"synthetic-request-001",sourceHash:"a".repeat(64),dailyRequests:5,monthlyRequests:25,maxOutputTokens:2048};
try{
 runtime=start();
 let client=quotaClient(await runtime.getDurableObjectNamespace("CATALOGUE_AI_QUOTA"));
 assert.equal((await runtime.dispatchFetch("http://localhost/reserve",{method:"POST"})).status,404);
 // Simultaneous duplicates: only one reservation may succeed.
 const duplicate=await Promise.all(Array.from({length:4},()=>client.reserveQuota(base)));
 assert.equal(duplicate.filter(x=>x.reserved).length,1);
 const r=duplicate.find(x=>x.reserved);
 await client.recordUsage({reservationId:r.id,status:"completed",usage:{inputTokens:20,outputTokens:5,estimatedUsd:null}});
 const more=await Promise.all(Array.from({length:8},(_,i)=>client.reserveQuota({...base,owner:"other-owner",requestId:"parallel-request-"+String(i).padStart(3,"0")})));
 assert.equal(more.filter(x=>x.reserved).length,4);
 assert.equal((await client.summary(base.owner)).daily,1);
 assert.equal((await client.summary("other-owner")).daily,4);
 await runtime.dispose();runtime=undefined;
 runtime=start();
 client=quotaClient(await runtime.getDurableObjectNamespace("CATALOGUE_AI_QUOTA"));
 const summary=await client.summary(base.owner);
 assert.equal(summary.daily,1);
 assert.equal(summary.providers[0].inputTokens,20);
 assert.equal(summary.providers[0].estimatedUsd,null);
 assert.equal((await client.reserveQuota(base)).reason,"duplicate");
 assert.equal((await client.reserveQuota({...base,requestId:"synthetic-request-002"})).reason,"quota");
 console.log("PASS: actual local workerd SQLite, concurrent deduplication, account provider ceiling, owner isolation, restart persistence, no public quota route.");
}finally{if(runtime)await runtime.dispose();await rm(dir,{recursive:true,force:true})}

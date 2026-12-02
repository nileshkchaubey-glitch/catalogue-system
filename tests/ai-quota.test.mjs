import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {AIQuotaLedger,quotaClient,CatalogueAIQuota} from "../server/ai-quota.mjs";
import {createHttpAITransport} from "../server/ai-provider-transport.mjs";
import {providerStatus} from "../server/ai-provider-status.mjs";
function storage(){
 const db=new DatabaseSync(":memory:");
 return {db,sql:{exec(query,...args){const s=db.prepare(query);if(/^SELECT/i.test(query))return {toArray:()=>s.all(...args)};s.run(...args);return {toArray:()=>[]}}},transactionSync(fn){db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}}};
}
const now=Date.parse("2026-12-03T00:00:00Z");
const base={owner:"owner-one",profileId:"gemini-test",provider:"gemini",requestId:"synthetic-request-001",sourceHash:"a".repeat(64),dailyRequests:5,monthlyRequests:25,maxOutputTokens:2048};
test("SQLite quota persists across ledger recreation, blocks duplicate and shared provider/global ceilings",()=>{
 const store=storage();try{
 let q=new AIQuotaLedger(store,()=>now);const first=q.reserve(base);assert.equal(first.reserved,true);
 assert.equal(q.complete({reservationId:first.id,status:"failed"}).updated,true);
 assert.equal(q.complete({reservationId:first.id,status:"completed",usage:{inputTokens:5,outputTokens:2,estimatedUsd:null}}).updated,false);
 q=new AIQuotaLedger(store,()=>now);
 assert.equal(q.reserve({...base,provider:"openai",profileId:"openai-test"}).reason,"duplicate");
 for(let i=2;i<=5;i++)assert.equal(q.reserve({...base,owner:"owner-two",requestId:"synthetic-request-00"+i}).reserved,true);
 assert.equal(q.reserve({...base,owner:"owner-three",profileId:"gemini-other",requestId:"synthetic-request-006"}).reason,"quota");
 for(let i=1;i<=5;i++)assert.equal(q.reserve({...base,provider:"openai",profileId:"openai-test",requestId:"openai-request-00"+i}).reserved,true);
 assert.equal(q.reserve({...base,provider:"bedrock",profileId:"bedrock-test",requestId:"bedrock-request-001"}).reason,"quota");
 assert.equal(q.summary("owner-one").daily,6);assert.equal(q.summary("owner-two").daily,4);
 assert.equal(q.summary("owner-one").providers.find(p=>p.provider==="gemini").estimatedUsd,null);
 q=new AIQuotaLedger(store,()=>now+86400000);assert.equal(q.summary("owner-one").daily,0);assert.equal(q.summary("owner-one").monthly,6);
 assert.equal(q.reserve({...base,requestId:"synthetic-request-007"}).reserved,true);
 }finally{store.db.close()}
});
test("quota binding uses a single internal object and records valid usage",async()=>{
 const store=storage();try{
 const object=new CatalogueAIQuota({storage:store}),names=[];
 const client=quotaClient({idFromName:n=>{names.push(n);return n},get:()=>({fetch:(url,opts)=>object.fetch(new Request(url,opts))})});
 const r=await client.reserveQuota(base);assert.equal(r.reserved,true);
 await client.recordUsage({reservationId:r.id,status:"completed",usage:{inputTokens:50,outputTokens:25,estimatedUsd:null}});
 const s=await client.summary(base.owner);assert.equal(s.providers[0].inputTokens,50);assert.equal(s.providers[0].estimatedUsd,null);
 assert.deepEqual(names,["catalogue-ai-account-v1"]);
 }finally{store.db.close()}
});
test("provider settings are fail-closed and never return keys",()=>{
 const s=providerStatus({CATALOGUE_GEMINI_API_KEY:"synthetic-secret"});
 assert.equal(s.automaticExtraction,false);assert.equal(s.profiles.length,4);assert.equal(s.profiles.every(p=>!p.available),true);
 assert.equal(s.profiles.find(p=>p.provider==="gemini").configured,true);
 assert.equal(JSON.stringify(s).includes("synthetic-secret"),false);
 assert.equal(s.quotaConfigured,false);
});
test("HTTP transport pins provider host, injects only server secret and refuses redirects or disabled profile",async()=>{
 const calls=[],transport=createHttpAITransport({CATALOGUE_OPENAI_API_KEY:"synthetic-secret"},async(url,options)=>{calls.push({url,options});return Response.json({status:"completed"})});
 const profile={provider:"openai",enabled:true,model:"gpt-4.1-mini"},request={provider:"openai",modelId:profile.model,url:"https://api.openai.com/v1/responses",body:"{}"};
 assert.deepEqual(await transport({profile,request}),{status:"completed"});
 assert.equal(calls[0].options.headers.Authorization,"Bearer synthetic-secret");
 assert.equal(calls[0].options.redirect,"error");
 await assert.rejects(()=>transport({profile,request:{...request,url:"https://example.invalid"}}),/Invalid/);
 await assert.rejects(()=>transport({profile:{...profile,enabled:false},request}),/unavailable/);
 assert.equal(calls.length,1);
});

import assert from "node:assert/strict";
import test from "node:test";
import {createProviderRegistry,prepareProviderImage,parseProviderProposal,createExtractionGateway} from "../server/ai-provider-gateway.mjs";
import {BEDROCK_MODELS} from "../server/bedrock-extraction.mjs";
import {validExtractionProposal} from "../shared/extraction-proposal.mjs";
const now=Date.parse("2026-12-03T00:00:00Z");
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==","base64");
const input={image,format:"png",kind:"product-photo",categories:["Boxes"]};
const base={enabled:true,dataPolicy:"synthetic-only",dailyRequests:5,monthlyRequests:25};
const profiles=[
 {...base,id:"bedrock-test",provider:"bedrock",mode:"standard",model:BEDROCK_MODELS.standard.id},
 {...base,id:"gemini-test",provider:"gemini",model:"gemini-3.1-flash-lite"},
 {...base,id:"openai-test",provider:"openai",model:"gpt-4.1-mini"},
];
const registry=createProviderRegistry(profiles);
const entitlement={allowed:true,zeroAdditionalCost:true,checkedAt:now,expiresAt:now+60000,sourceClass:"synthetic",plan:{accountPlanType:"FREE",accountPlanStatus:"ACTIVE",accountPlanRemainingCredits:{amount:84,unit:"USD"},accountPlanExpirationDate:"2027-01-17T00:00:00Z"}};
const known=value=>({value,locator:"Visible label"});
const missing={value:null,locator:null};
const content=JSON.stringify({products:[{name:known("Synthetic tray"),category:missing,variants:[{size:known("250 ml"),unit:known("Pack"),purchase:missing,selling:known("6.75")}]}]});
function response(profile){
 if(profile.provider==="bedrock")return {model:profile.model,choices:[{finish_reason:"stop",message:{content}}],usage:{prompt_tokens:397,completion_tokens:112}};
 if(profile.provider==="gemini")return {modelVersion:profile.model,candidates:[{finishReason:"STOP",content:{parts:[{text:content}]}}],usageMetadata:{promptTokenCount:200,candidatesTokenCount:100,thoughtsTokenCount:15}};
 return {model:profile.model,status:"completed",output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:content}]}],usage:{input_tokens:200,output_tokens:100}};
}
test("three providers use separate request formats and one verified draft proposal",async()=>{
 const results=[];
 for(const p of profiles){
  const profile=registry.get(p.id),{context,request}=await prepareProviderImage(profile,input,entitlement,now);
  const body=JSON.parse(request.body);
  assert.equal(request.provider,profile.provider);
  if(profile.provider==="gemini"){assert.equal(new URL(request.url).hostname,"generativelanguage.googleapis.com");assert.equal(body.contents[0].parts[0].inlineData.data,image.toString("base64"));assert.equal(body.generationConfig.maxOutputTokens,2048)}
  if(profile.provider==="openai"){assert.equal(request.url,"https://api.openai.com/v1/responses");assert.equal(body.store,false);assert.equal(body.max_output_tokens,2048)}
  const result=parseProviderProposal(profile,response(profile),context);
  assert.equal(validExtractionProposal(result.proposal),true);
  assert.equal(result.proposal.products[0].variants[0].purchase.value,null);
  if(profile.provider==="gemini")assert.equal(result.usage.outputTokens,115);
  if(profile.provider!=="bedrock")assert.equal(result.usage.estimatedUsd,null);
  results.push(result.proposal);
 }
 assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);
});
test("trusted registry rejects arbitrary providers and disabled profiles; status excludes secrets",()=>{
 assert.throws(()=>createProviderRegistry([{...profiles[1],provider:"other"}]),/Invalid/);
 assert.throws(()=>createProviderRegistry([{...profiles[1],model:"https://example.invalid"}]),/Unapproved/);
 assert.throws(()=>createProviderRegistry([profiles[0],profiles[0]]),/Invalid/);
 const r=createProviderRegistry([{...profiles[1],enabled:false,key:"secret",url:"https://example.invalid"}]);
 assert.throws(()=>r.get("gemini-test"),/not enabled/);
 assert.equal(JSON.stringify(r.list()).includes("secret"),false);
 assert.equal(JSON.stringify(r.list()).includes("example.invalid"),false);
});
test("provider gateway requires consent, verified entitlement, source policy and quota before a single invocation",async()=>{
 const calls=[],records=[];
 const config={registry,clock:()=>now,verifyOwner:async s=>s==="authenticated"?"owner":null,
  verifyEntitlement:async()=>entitlement,reserveQuota:async()=>({reserved:true,id:"reservation"}),invoke:async({profile})=>{calls.push(profile.id);return response(profile)},recordUsage:async r=>records.push(r)};
 const args={session:"authenticated",profileId:"gemini-test",requestId:"synthetic-request-001",consent:true,input};
 const run=opts=>createExtractionGateway({...config,...opts});
 await assert.rejects(()=>run({})({...args,consent:false}),/authorization/);
 await assert.rejects(()=>run({})({...args,session:"anonymous"}),/authorization/);
 await assert.rejects(()=>run({verifyEntitlement:async()=>({...entitlement,zeroAdditionalCost:false})})(args),/allowance/);
 await assert.rejects(()=>run({verifyEntitlement:async()=>({...entitlement,checkedAt:now-61000})})(args),/allowance/);
 await assert.rejects(()=>run({verifyEntitlement:async()=>({...entitlement,sourceClass:"private"})})(args),/synthetic/);
 await assert.rejects(()=>run({reserveQuota:async()=>({reserved:false})})(args),/limit/);
 assert.deepEqual(calls,[]);
 const result=await run({})(args);
 assert.equal(result.provider,"gemini");assert.deepEqual(calls,["gemini-test"]);assert.equal(records[0].status,"completed");
 assert.equal(result.usage.estimatedUsd,null);
 await assert.rejects(()=>run({invoke:async({profile})=>{calls.push(profile.id);throw Error("upstream secret error")}})({...args,requestId:"synthetic-request-002"}),/no automatic retry/);
 assert.deepEqual(calls,["gemini-test","gemini-test"]);assert.equal(records.at(-1).status,"failed");
});
test("provider parsers fail closed on refusal, wrong model, malformed or truncated responses",async()=>{
 for(const p of profiles.slice(1)){
 const profile=registry.get(p.id),{context}=await prepareProviderImage(profile,input,entitlement,now);
 const r=response(profile);
 if(profile.provider==="gemini"){r.candidates[0].finishReason="MAX_TOKENS"}else{r.status="incomplete"}
 assert.throws(()=>parseProviderProposal(profile,r,context),/Incomplete/);
 const wrong=response(profile);if(profile.provider==="gemini")wrong.modelVersion="wrong";else wrong.model="wrong";
 assert.throws(()=>parseProviderProposal(profile,wrong,context),/model response/);
 }
});

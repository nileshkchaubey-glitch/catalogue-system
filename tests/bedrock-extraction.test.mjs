import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {assertFreePlan,prepareBedrockImage,parseBedrockProposal,BEDROCK_MODELS} from "../server/bedrock-extraction.mjs";
import {validExtractionProposal} from "../shared/extraction-proposal.mjs";
const now=Date.parse("2026-12-02T00:00:00Z");
const plan={accountPlanType:"FREE",accountPlanStatus:"ACTIVE",accountPlanRemainingCredits:{amount:84,unit:"USD"},accountPlanExpirationDate:"2027-01-17T00:00:00Z"};
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==","base64");
const args={image,format:"png",kind:"product-photo",categories:["Boxes"],plan,checkedAt:now,now};
const missing={value:null,locator:null};
const known=value=>({value,locator:"Visible label"});
const data={products:[{name:known("Synthetic tray"),category:missing,variants:[{size:known("250 ml"),unit:known("Pack"),purchase:missing,selling:known("6.75")}]}]};
const response=(content,mode="standard")=>({model:BEDROCK_MODELS[mode].id,choices:[{finish_reason:"stop",message:{content}}],usage:{prompt_tokens:397,completion_tokens:112}});
test("Bedrock request stays in the allowlist and matches the original image checksum",async()=>{
 const {context,request}=await prepareBedrockImage(args);
 assert.equal(request.modelId,BEDROCK_MODELS.standard.id);
 assert.equal(context.source.sha256,createHash("sha256").update(image).digest("hex"));
 const body=JSON.parse(request.body);
 assert.equal(body.max_tokens,2048);
 assert.equal(body.messages[0].content[0].image_url.url,"data:image/png;base64,"+image.toString("base64"));
 await assert.rejects(()=>prepareBedrockImage({...args,mode:"unapproved"}),/Unsupported/);
 await assert.rejects(()=>prepareBedrockImage({...args,format:"pdf"}),/PNG or JPEG/);
 await assert.rejects(()=>prepareBedrockImage({...args,image:new Uint8Array(1048577)}),/1 MiB/);
});
test("pilot fails closed when AWS Free Plan evidence is missing, stale, paid or expiring",()=>{
 assert.doesNotThrow(()=>assertFreePlan(plan,now,now));
 for(const p of [{...plan,accountPlanType:"PAID"},{...plan,accountPlanRemainingCredits:{amount:4.99,unit:"USD"}},{...plan,accountPlanExpirationDate:"2026-12-01"},{...plan,accountPlanStatus:"EXPIRED"}])
   assert.throws(()=>assertFreePlan(p,now,now),/unavailable/);
 assert.throws(()=>assertFreePlan(plan,now-60001,now),/unavailable/);
});
test("proposal parser keeps unknowns and attaches authoritative source identity",async()=>{
 const {context}=await prepareBedrockImage(args);
 const result=parseBedrockProposal(response(JSON.stringify(data)),context);
 assert.equal(validExtractionProposal(result.proposal),true);
 assert.deepEqual(result.proposal.products[0].variants[0].purchase,{value:null,evidence:[],confidence:null});
 assert.equal(result.proposal.products[0].name.evidence[0].sourceId,context.source.id);
 assert.equal(result.proposal.products[0].name.confidence,null);
 assert.ok(Math.abs(result.usage.estimatedUsd-0.00009162)<1e-12);
 const fenced="\x60\x60\x60json\n"+JSON.stringify(data)+"\n\x60\x60\x60";
 assert.deepEqual(parseBedrockProposal(response(fenced),context),result);
});
test("parser rejects fabricated structure, unsupported values and truncated responses",async()=>{
 const {context}=await prepareBedrockImage(args);
 for(const mutate of [d=>{d.products[0].name.locator=null},d=>{d.products[0].variants[0].selling.value="MRP"},d=>{d.products[0].category=known("Invented category")},d=>{d.products[0].variants[0].purchase={value:null,locator:"Unknown"}},d=>{d.products[0].rate="1"}]){
   const copy=structuredClone(data);mutate(copy);
   assert.throws(()=>parseBedrockProposal(response(JSON.stringify(copy)),context));
 }
 const truncated=response(JSON.stringify(data));truncated.choices[0].finish_reason="length";
 assert.throws(()=>parseBedrockProposal(truncated,context),/Incomplete/);
 assert.throws(()=>parseBedrockProposal(response(JSON.stringify(data),"advanced"),context),/Unexpected|unexpected/);
});

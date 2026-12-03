import test from "node:test";
import assert from "node:assert/strict";
import {createHash,createHmac} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {signAwsPost,awsCredentials,createAwsPilot} from "../server/aws-ai-pilot.mjs";
import {extractPilot} from "../server/ai-extract-route.mjs";
import {createProviderRegistry} from "../server/ai-provider-gateway.mjs";
import {CatalogueAIQuota,quotaClient} from "../server/ai-quota.mjs";
import {providerStatus} from "../server/ai-provider-status.mjs";
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==","base64");
const hash=createHash("sha256").update(image).digest("hex"),owner="synthetic-owner",accountId="123456789012";
const profile={id:"bedrock-standard",provider:"bedrock",mode:"standard",model:"mistral.ministral-3-8b-instruct",enabled:true,dataPolicy:"synthetic-only",dailyRequests:5,monthlyRequests:25};
const now=Date.now();
const credentials={CATALOGUE_AWS_ACCESS_KEY_ID:"ASIA"+"A".repeat(16),CATALOGUE_AWS_SECRET_ACCESS_KEY:"synthetic-secret",CATALOGUE_AWS_SESSION_TOKEN:"synthetic-token",CATALOGUE_AWS_CREDENTIAL_EXPIRY:new Date(now+3600000).toISOString(),CATALOGUE_AWS_ACCOUNT_ID:accountId,CATALOGUE_AWS_ROLE_NAME:"CatalogueStudio-Pilot",CATALOGUE_AWS_ROLE_ID:"AROA"+"A".repeat(17)};
const identityXml=(arn="arn:aws:sts::"+accountId+":assumed-role/CatalogueStudio-Pilot/test-session",user=credentials.CATALOGUE_AWS_ROLE_ID+":test-session",account=accountId)=>"<GetCallerIdentityResponse xmlns=\"https://sts.amazonaws.com/doc/2011-06-15/\"><GetCallerIdentityResult><Arn>"+arn+"</Arn><UserId>"+user+"</UserId><Account>"+account+"</Account></GetCallerIdentityResult><ResponseMetadata><RequestId>synthetic</RequestId></ResponseMetadata></GetCallerIdentityResponse>";
const identityResponse=()=>new Response(identityXml(),{headers:{"Content-Type":"text/xml"}});
const plan={accountId,accountPlanType:"FREE",accountPlanStatus:"ACTIVE",accountPlanRemainingCredits:{amount:84,unit:"USD"},accountPlanExpirationDate:(now+86400000)/1000};
const input={profileId:profile.id,requestId:"synthetic-request-001",consent:true,image:image.toString("base64"),format:"png",kind:"product-photo"};
const request=(data=input)=>new Request("https://example.invalid/api/ai/extract",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
const known=value=>({value,locator:"Visible label"}),missing={value:null,locator:null};
const modelResponse={model:profile.model,choices:[{finish_reason:"stop",message:{content:JSON.stringify({products:[{name:known("Synthetic tray"),category:missing,variants:[{size:known("250 ml"),unit:known("Pack"),purchase:missing,selling:known("6.75")}]}]})}}],usage:{prompt_tokens:500,completion_tokens:200}};
function quota(){
 const db=new DatabaseSync(":memory:");
 const storage={sql:{exec(query,...args){const s=db.prepare(query);if(/^SELECT/i.test(query))return {toArray:()=>s.all(...args)};s.run(...args);return {toArray:()=>[]}}},transactionSync(fn){db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}}};
 const obj=new CatalogueAIQuota({storage}),binding={idFromName:n=>n,get:()=>({fetch:(url,opts)=>obj.fetch(new Request(url,opts))})};
 return {db,binding};
}
test("fixed SigV4 signing agrees with independent Node HMAC calculation",async()=>{
 const at=Date.parse("2026-12-03T00:00:00Z"),url="https://freetier.us-east-1.api.aws/",body="{}",region="us-east-1",service="freetier";
 const creds={id:credentials.CATALOGUE_AWS_ACCESS_KEY_ID,secret:"synthetic-secret",token:"synthetic-token"};
 const headers={"content-type":"application/x-amz-json-1.0","x-amz-target":"AWSFreeTierService.GetAccountPlanState"};
 const signed=await signAwsPost({url,region,service,body,headers,credentials:creds,now:at});
 const digest=s=>createHash("sha256").update(s).digest("hex"),hmac=(k,s)=>createHmac("sha256",k).update(s).digest();
 const names="content-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token;x-amz-target",payload=digest(body);
 const canonical="content-type:application/x-amz-json-1.0\nhost:freetier.us-east-1.api.aws\nx-amz-content-sha256:"+payload+"\nx-amz-date:20261203T000000Z\nx-amz-security-token:synthetic-token\nx-amz-target:AWSFreeTierService.GetAccountPlanState\n";
 const scope="20261203/us-east-1/freetier/aws4_request";
 let key=Buffer.from("AWS4synthetic-secret");
 for(const p of ["20261203",region,service,"aws4_request"])key=hmac(key,p);
 const expected=hmac(key,["AWS4-HMAC-SHA256","20261203T000000Z",scope,digest(["POST","/","",canonical,names,payload].join("\n"))].join("\n")).toString("hex");
 assert.ok(signed.Authorization.endsWith("Signature="+expected));assert.equal(signed["x-amz-security-token"],"synthetic-token");
 assert.throws(()=>awsCredentials({...credentials,CATALOGUE_AWS_ACCESS_KEY_ID:"AKIA"+"A".repeat(16)},now));
 assert.throws(()=>awsCredentials({...credentials,CATALOGUE_AWS_CREDENTIAL_EXPIRY:new Date(now+1000).toISOString()},now));
});
test("pilot route uses approved source, fresh AWS plan and real quota reservation before one mocked inference",async()=>{
 const q=quota(),calls=[];
 const env={...credentials,CATALOGUE_AI_PILOT_ENABLED:"true",CATALOGUE_AI_PILOT_POLICY:JSON.stringify({owner,syntheticHashes:[hash],syntheticOnly:true,loggingReviewed:true}),CATALOGUE_AI_QUOTA:q.binding,CATALOGUE_AI_PROFILES:JSON.stringify([profile])};
 const registry=createProviderRegistry([profile]);
 const fetchAws=async(url,options)=>{calls.push({url,options});assert.equal(options.redirect,"error");assert.match(options.headers.Authorization,/AWS4-HMAC-SHA256/);if(url.includes("sts."))return identityResponse();return Response.json(url.includes("freetier")?plan:url.includes("/logging/modelinvocations")?{}:modelResponse)};
 try{
  assert.equal(providerStatus(env,owner).automaticExtraction,true);
  assert.equal(providerStatus(env,"other-owner").automaticExtraction,false);
  assert.equal((await extractPilot(request(),env,"other-owner",registry,fetchAws)).status,503);
  assert.equal((await extractPilot(request({...input,consent:false}),env,owner,registry,fetchAws)).status,400);
  const wrong=Buffer.from(image);wrong[wrong.length-1]^=1;
  assert.equal((await extractPilot(request({...input,image:wrong.toString("base64")}),env,owner,registry,fetchAws)).status,422);
  assert.equal(calls.length,0);
  const r=await extractPilot(request(),env,owner,registry,fetchAws);assert.equal(r.status,200);
  const result=await r.json();assert.equal(result.proposal.source.sha256,hash);assert.equal(result.proposal.products[0].variants[0].purchase.value,null);
  assert.equal(calls.filter(c=>c.url.includes("bedrock-runtime")).length,1);
  assert.equal(calls.filter(c=>c.url.includes("freetier")).length,2);
  assert.equal(calls.filter(c=>c.url.includes("sts.")).length,2);
  const logging=calls.find(c=>c.url.includes("/logging/modelinvocations"));assert.equal(logging.options.method,"GET");assert.equal(logging.options.body,undefined);assert.match(logging.options.headers.Authorization,/ap-south-1\/bedrock\/aws4_request/);
  assert.equal((await quotaClient(q.binding).summary(owner)).daily,1);
  assert.equal((await extractPilot(request(),env,owner,registry,fetchAws)).status,422);
  assert.equal(calls.filter(c=>c.url.includes("bedrock-runtime")).length,1);
  const paid=async(url)=>{if(url.includes("sts."))return identityResponse();assert.ok(url.includes("freetier"));return Response.json({...plan,accountPlanType:"PAID"})};
  assert.equal((await extractPilot(request({...input,requestId:"synthetic-request-002"}),env,owner,registry,paid)).status,422);
  assert.equal((await quotaClient(q.binding).summary(owner)).daily,1);
  const upgradeRace=async(url)=>{if(url.includes("sts."))return identityResponse();assert.ok(url.includes("freetier"));return Response.json({...plan,accountPlanType:(++checks===1?"FREE":"PAID")})};
  let checks=0;
  assert.equal((await extractPilot(request({...input,requestId:"synthetic-request-003"}),env,owner,registry,upgradeRace)).status,422);
  assert.equal(checks,2);assert.equal((await quotaClient(q.binding).summary(owner)).daily,2);
  for(const [i,loggingResult] of [Response.json({loggingConfig:{imageDataDeliveryEnabled:true}}),Response.json({unexpected:true}),Response.json({}, {status:403})].entries()){
   const blocked=async(url)=>{if(url.includes("sts."))return identityResponse();if(url.includes("freetier"))return Response.json(plan);assert.ok(url.includes("/logging/modelinvocations"));return loggingResult};
   assert.equal((await extractPilot(request({...input,requestId:"synthetic-logging-00"+i}),env,owner,registry,blocked)).status,422);
  }
  assert.equal((await quotaClient(q.binding).summary(owner)).daily,5);
 }finally{q.db.close()}
});

test("AWS runtime pins the exact assumed role identity and rejects root, wrong role and recreated role",async()=>{
 assert.throws(()=>awsCredentials({...credentials,CATALOGUE_AWS_ROLE_ID:undefined},now));
 assert.throws(()=>awsCredentials({...credentials,CATALOGUE_AWS_ROLE_NAME:"OtherProject"},now));
 for(const xml of [identityXml("arn:aws:iam::"+accountId+":root",accountId),identityXml("arn:aws:sts::"+accountId+":assumed-role/OtherRole/test-session"),identityXml(undefined,"AROA"+"B".repeat(17)+":test-session"),identityXml(undefined,undefined,"999999999999"),identityXml().replace("</Account>","</Account><Account>"+accountId+"</Account>"),"<!DOCTYPE test>"+identityXml()]){
  const calls=[];const aws=createAwsPilot(credentials,async(url)=>{calls.push(url);return new Response(xml)});
  await assert.rejects(()=>aws.checkPlan(),/unavailable/);assert.deepEqual(calls,["https://sts.ap-south-1.amazonaws.com/"]);
 }
 const aws=createAwsPilot(credentials,async(url,opts)=>{if(url.includes("sts.")){assert.equal(opts.body,"Action=GetCallerIdentity&Version=2011-06-15");assert.match(opts.headers.Authorization,/ap-south-1\/sts\/aws4_request/);return identityResponse()}return Response.json(plan)});
 assert.equal((await aws.checkPlan()).plan.accountId,accountId);
});

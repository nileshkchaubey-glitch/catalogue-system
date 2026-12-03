import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Miniflare} from "miniflare";
import {handleProtectedAPI} from "../../server/gateway.mjs";
import {quotaClient} from "../../server/ai-quota.mjs";

// Exercise the authenticated HTTP gateway and actual local Durable Object together.
// Every upstream request is intercepted; no real credentials or network inference.
const origin="https://catalogue.example.invalid";
const owner="a0000000-0000-4000-8000-000000000001",other="a0000000-0000-4000-8000-000000000002";
const profileId="b0000000-0000-4000-8000-000000000001",otherProfile="b0000000-0000-4000-8000-000000000002";
const image="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";
const hash=createHash("sha256").update(Buffer.from(image,"base64")).digest("hex");
const profile={id:"bedrock-standard",provider:"bedrock",mode:"standard",model:"mistral.ministral-3-8b-instruct",enabled:true,dataPolicy:"synthetic-only",dailyRequests:5,monthlyRequests:25};
const accountId="123456789012";
const known=value=>({value,locator:"Visible label"}),missing={value:null,locator:null};
const modelResponse={model:profile.model,choices:[{finish_reason:"stop",message:{content:JSON.stringify({products:[{name:known("Synthetic tray"),category:missing,variants:[{size:known("250 ml"),unit:known("Pack"),purchase:missing,selling:missing}]}]})}}],usage:{prompt_tokens:500,completion_tokens:200}};
const dir=await mkdtemp(join(tmpdir(),"catalogue-ai-gateway-"));
const source=await readFile(new URL("../../server/ai-quota.mjs",import.meta.url),"utf8");
let runtime;
const calls=[],unexpected=[];
let authActive=true,planType="FREE";
try{
 runtime=new Miniflare({modules:true,script:source+'\nexport default {fetch(){return new Response("Unavailable",{status:404})}};',compatibilityDate:"2026-05-01",host:"127.0.0.1",port:0,durableObjects:{CATALOGUE_AI_QUOTA:{className:"CatalogueAIQuota",useSQLite:true}},durableObjectsPersist:dir});
 const binding=await runtime.getDurableObjectNamespace("CATALOGUE_AI_QUOTA");
 const env={SUPABASE_URL:"http://127.0.0.1:54321",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_synthetic_gateway",CATALOGUE_RELATIONAL_ENABLED:"true",CATALOGUE_AI_PILOT_ENABLED:"true",CATALOGUE_AI_PROFILES:JSON.stringify([profile]),CATALOGUE_AI_PILOT_POLICY:JSON.stringify({owner,syntheticHashes:[hash],syntheticOnly:true,loggingReviewed:true}),CATALOGUE_AI_QUOTA:binding,CATALOGUE_AWS_ACCESS_KEY_ID:"ASIA"+"A".repeat(16),CATALOGUE_AWS_SECRET_ACCESS_KEY:"synthetic-secret",CATALOGUE_AWS_SESSION_TOKEN:"synthetic-token",CATALOGUE_AWS_CREDENTIAL_EXPIRY:new Date(Date.now()+3600000).toISOString(),CATALOGUE_AWS_ACCOUNT_ID:accountId,CATALOGUE_AWS_ROLE_NAME:"CatalogueStudio-Pilot",CATALOGUE_AWS_ROLE_ID:"AROA"+"A".repeat(17)};
 const mock=async(url,options)=>{
  const u=new URL(url);calls.push(u.hostname+u.pathname);
  if(u.origin===env.SUPABASE_URL){
   const token=new Headers(options.headers).get("Authorization");
   const actor=token==="Bearer other-access"?other:token==="Bearer owner-access"?owner:null;
   if(!actor||!authActive)return Response.json({}, {status:401});
   if(u.pathname==="/auth/v1/user")return Response.json({id:actor,role:"authenticated",is_anonymous:false});
   if(u.pathname==="/rest/v1/business_profiles")return Response.json([{id:actor===owner?profileId:otherProfile,owner_id:actor,business_name:"Synthetic catalogue",currency:"INR"}]);
  }
  if(u.hostname==="sts.ap-south-1.amazonaws.com")return new Response("<GetCallerIdentityResponse><GetCallerIdentityResult><Arn>arn:aws:sts::"+accountId+":assumed-role/CatalogueStudio-Pilot/test-session</Arn><UserId>"+env.CATALOGUE_AWS_ROLE_ID+":test-session</UserId><Account>"+accountId+"</Account></GetCallerIdentityResult></GetCallerIdentityResponse>");
  if(u.hostname==="freetier.us-east-1.api.aws"&&u.pathname==="/")return Response.json({accountId,accountPlanType:planType,accountPlanStatus:"ACTIVE",accountPlanRemainingCredits:{amount:84,unit:"USD"},accountPlanExpirationDate:Date.now()/1000+86400});
  if(u.hostname==="bedrock.ap-south-1.amazonaws.com"&&u.pathname==="/logging/modelinvocations")return Response.json({});
  if(u.hostname==="bedrock-runtime.ap-south-1.amazonaws.com"&&u.pathname==="/model/"+profile.model+"/invoke")return Response.json(modelResponse);
  unexpected.push(u.hostname+u.pathname);
  return Response.json({}, {status:500});
 };
 const body={profileId:profile.id,requestId:"synthetic-gateway-001",consent:true,image,format:"png",kind:"product-photo"};
 const request=(path,{token="owner-access",ownerHeader=profileId,requestOrigin=origin,method="POST",payload=body,bindings=env}={})=>{
  const headers=new Headers({"Content-Type":"application/json","Origin":requestOrigin});
  if(token)headers.set("Cookie","catalogue_access="+token);
  if(ownerHeader)headers.set("X-Owner-Profile",ownerHeader);
  return handleProtectedAPI(new Request(origin+path,{method,headers,...(method==="GET"?{}:{body:JSON.stringify(payload)})}),bindings,mock);
 };
 const extract=options=>request("/api/ai/extract",options);
 const status=options=>request("/api/ai/providers",{method:"GET",...options});
 const awsCalls=()=>calls.filter(x=>x.startsWith("sts.")||x.startsWith("freetier.")||x.startsWith("bedrock-runtime.")||x.startsWith("bedrock."));
 assert.equal((await extract({token:null})).status,401);
 assert.equal((await extract({requestOrigin:"https://foreign.example.invalid"})).status,403);
 assert.equal((await extract({ownerHeader:null})).status,403);
 assert.equal((await extract({token:"other-access",ownerHeader:profileId})).status,403);
 assert.equal((await extract({token:"other-access",ownerHeader:otherProfile})).status,503);
 assert.equal((await extract({bindings:{...env,CATALOGUE_AI_PILOT_ENABLED:"false"}})).status,503);
 assert.equal((await extract({bindings:{...env,CATALOGUE_RELATIONAL_ENABLED:"false"}})).status,404);
 assert.equal((await extract({payload:{...body,consent:false}})).status,400);
 authActive=false;assert.equal((await extract()).status,401);authActive=true;
 assert.equal(awsCalls().length,0);
 const before=await status();assert.equal(before.status,200);
 const availability=await before.json();assert.equal(availability.automaticExtraction,true);assert.equal(availability.usage.daily,0);
 assert.equal((await (await status({token:"other-access",ownerHeader:otherProfile})).json()).automaticExtraction,false);
 const result=await extract();assert.equal(result.status,200);
 assert.equal(result.headers.get("Cache-Control"),"no-store");
 const proposal=(await result.json()).proposal;
 assert.equal(proposal.source.sha256,hash);assert.equal(proposal.products[0].variants[0].purchase.value,null);
 assert.equal(awsCalls().filter(x=>x.startsWith("bedrock-runtime.")).length,1);
 assert.equal((await extract()).status,422);
 planType="PAID";
 assert.equal((await extract({payload:{...body,requestId:"synthetic-gateway-002"}})).status,422);
 assert.equal(awsCalls().filter(x=>x.startsWith("bedrock-runtime.")).length,1);
 assert.equal((await (await status()).json()).usage.daily,1);
 assert.equal((await quotaClient(binding).summary(other)).daily,0);
 assert.equal((await runtime.dispatchFetch("http://localhost/reserve",{method:"POST"})).status,404);
 assert.deepEqual(unexpected,[]);
 assert.equal(calls.some(p=>p.includes("/rpc/")||p.includes("/storage/")),false);
 console.log("PASS: authenticated gateway + local workerd SQLite quota; origin, session, owner, disable gates, consent, duplicate, paid plan, private usage, no workspace writes or external requests.");
}finally{if(runtime)await runtime.dispose();await rm(dir,{recursive:true,force:true})}

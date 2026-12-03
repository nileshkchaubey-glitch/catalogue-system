import test from "node:test";
import assert from "node:assert/strict";
import {checkAwsPilotReadiness} from "../scripts/check-aws-pilot.mjs";
const now=Date.parse("2026-12-03T00:00:00Z"),account="123456789012",role="CatalogueStudio-Pilot",roleId="AROA"+"A".repeat(17);
const env={CATALOGUE_AWS_ACCESS_KEY_ID:"ASIA"+"A".repeat(16),CATALOGUE_AWS_SECRET_ACCESS_KEY:"synthetic-secret",CATALOGUE_AWS_SESSION_TOKEN:"synthetic-token",CATALOGUE_AWS_CREDENTIAL_EXPIRY:new Date(now+3600000).toISOString(),CATALOGUE_AWS_ACCOUNT_ID:account,CATALOGUE_AWS_ROLE_NAME:role,CATALOGUE_AWS_ROLE_ID:roleId};
const xml="<GetCallerIdentityResponse><GetCallerIdentityResult><Arn>arn:aws:sts::"+account+":assumed-role/"+role+"/test-session</Arn><UserId>"+roleId+":test-session</UserId><Account>"+account+"</Account></GetCallerIdentityResult></GetCallerIdentityResponse>";
test("operator readiness probe performs only three read checks, redacts all sensitive values, and stops on denial",async()=>{
 const calls=[];
 const run=(input=env,deny="")=>checkAwsPilotReadiness(input,async(url,options)=>{
  calls.push(url);
  assert.match(options.headers.Authorization,/AWS4-HMAC-SHA256/);
  if(url.includes(deny)&&deny)return Response.json({secret:"upstream-private-error"},{status:403});
  if(url.includes("sts."))return new Response(xml);
  if(url.includes("freetier."))return Response.json({accountId:account,accountPlanType:"FREE",accountPlanStatus:"ACTIVE",accountPlanRemainingCredits:{amount:84,unit:"USD"},accountPlanExpirationDate:(now+86400000)/1000});
  if(url.includes("/logging/modelinvocations"))return Response.json({});
  throw Error("Unexpected request");
 },()=>now);
 const denied=await run({});
 assert.equal(denied.ready,false);assert.deepEqual(calls,[]);
 const ok=await run();assert.deepEqual(ok,{credentials:"PASS",identityAndFreePlan:"PASS",logging:"PASS",ready:true});
 assert.deepEqual(calls,["https://sts.ap-south-1.amazonaws.com/","https://freetier.us-east-1.api.aws/","https://bedrock.ap-south-1.amazonaws.com/logging/modelinvocations"]);
 calls.length=0;
 assert.equal((await run(env,"sts.")).identityAndFreePlan,"FAIL");assert.equal(calls.length,1);
 calls.length=0;
 const blocked=await run(env,"/logging/");assert.equal(blocked.ready,false);assert.equal(blocked.logging,"FAIL");assert.equal(calls.length,3);
 for(const value of [account,role,roleId,env.CATALOGUE_AWS_SECRET_ACCESS_KEY,env.CATALOGUE_AWS_SESSION_TOKEN,"upstream-private-error"])assert.ok(!JSON.stringify([ok,blocked]).includes(value));
});

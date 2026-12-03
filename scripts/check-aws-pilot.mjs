import {pathToFileURL} from "node:url";
import {awsCredentials,createAwsPilot} from "../server/aws-ai-pilot.mjs";

// Read-only, opt-in operator check. Never emits credentials, upstream errors,
// account/role identifiers or response bodies; never invokes a model.
export async function checkAwsPilotReadiness(env,fetchAws=fetch,clock=Date.now){
 const status={credentials:"FAIL",identityAndFreePlan:"NOT RUN",logging:"NOT RUN",ready:false};
 try{awsCredentials(env,clock());status.credentials="PASS"}catch{return status}
 const pilot=createAwsPilot(env,fetchAws,clock);
 try{await pilot.checkPlan();status.identityAndFreePlan="PASS"}catch{status.identityAndFreePlan="FAIL";return status}
 try{await pilot.checkLogging();status.logging="PASS"}catch{status.logging="FAIL";return status}
 return {...status,ready:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3||process.argv[2]!=="--check"){
  console.error("Use --check with owner-provided, dedicated temporary runtime bindings in the local process environment.");
  process.exitCode=2;
 }else{
  const result=await checkAwsPilotReadiness(process.env);
  console.log(JSON.stringify(result));
  if(!result.ready)process.exitCode=1;
 }
}

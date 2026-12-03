import {createExtractionGateway} from "./ai-provider-gateway.mjs";
import {createAwsPilot,awsCredentials} from "./aws-ai-pilot.mjs";
import {quotaClient} from "./ai-quota.mjs";
export function approvedPilot(env,owner){
 try{
  if(env.CATALOGUE_AI_PILOT_ENABLED!=="true"||!env.CATALOGUE_AI_QUOTA)return null;
  awsCredentials(env);
  const config=JSON.parse(env.CATALOGUE_AI_PILOT_POLICY||"null");
  if(!config||config.owner!==owner||!Array.isArray(config.syntheticHashes)||!config.syntheticHashes.length||config.syntheticHashes.length>20||
   config.syntheticHashes.some(h=>typeof h!=="string"||!/^[a-f0-9]{64}$/.test(h)))return null;
  // The deployment operator must explicitly verify source privacy and invocation logging before approving a hash.
  if(config.syntheticOnly!==true||config.loggingReviewed!==true)return null;
  return new Set(config.syntheticHashes);
 }catch{return null}
}
const reply=(message,status)=>Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
async function body(request){
 if(request.headers.get("Content-Type")!=="application/json"||!request.body)throw Error("Invalid request");
 const reader=request.body.getReader(),chunks=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1410000){await reader.cancel();throw Error("Request too large")}chunks.push(value)}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export async function extractPilot(request,env,owner,registry,fetchAws=fetch){
 if(request.method!=="POST")return reply("Method unavailable.",405);
 const approved=approvedPilot(env,owner);
 if(!approved)return reply("Automatic extraction is not enabled.",503);
 let data,image;
 try{
  data=await body(request);
  if(!data||Object.keys(data).sort().join(",")!=="consent,format,image,kind,profileId,requestId"||data.consent!==true||
    typeof data.image!=="string"||data.image.length>1398104||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.image))throw Error("Invalid request");
  const decoded=atob(data.image);if(btoa(decoded)!==data.image)throw Error("Invalid image encoding");
  image=Uint8Array.from(decoded,c=>c.charCodeAt(0));
  if(!image.length||image.length>1048576)throw Error("Invalid image");
 }catch{return reply("Choose an approved PNG/JPEG image and confirm consent.",400)}
 try{
  const profile=registry.get(data.profileId);
  if(profile.provider!=="bedrock"||profile.dataPolicy!=="synthetic-only")return reply("Provider not enabled for this pilot.",403);
  const aws=createAwsPilot(env,fetchAws),quota=quotaClient(env.CATALOGUE_AI_QUOTA);
  const gateway=createExtractionGateway({registry,verifyOwner:async()=>owner,
   verifyEntitlement:async({sourceHash})=>{
    if(!approved.has(sourceHash))return null;
    const state=await aws.checkPlan();
    return {...state,allowed:true,zeroAdditionalCost:true,sourceClass:"synthetic"};
   },reserveQuota:quota.reserveQuota,recordUsage:quota.recordUsage,invoke:aws.invoke});
  const result=await gateway({session:null,profileId:data.profileId,requestId:data.requestId,consent:true,
   input:{image,format:data.format,kind:data.kind,categories:[]}});
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
 }catch{return reply("Extraction unavailable. Check the approved source, provider allowance and usage limits. No automatic retry.",422)}
}

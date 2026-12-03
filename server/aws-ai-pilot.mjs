import {BEDROCK_MODELS,assertFreePlan} from "./bedrock-extraction.mjs";
const encoder=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
const sha=async s=>hex(await crypto.subtle.digest("SHA-256",encoder.encode(s)));
async function hmac(key,s){return new Uint8Array(await crypto.subtle.sign("HMAC",await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]),encoder.encode(s)))}
const fail=()=>{throw Error("AWS pilot runtime unavailable.")};
export function awsCredentials(env,now=Date.now()){
 const id=env.CATALOGUE_AWS_ACCESS_KEY_ID,secret=env.CATALOGUE_AWS_SECRET_ACCESS_KEY,token=env.CATALOGUE_AWS_SESSION_TOKEN,expires=Date.parse(env.CATALOGUE_AWS_CREDENTIAL_EXPIRY);
 const roleName=env.CATALOGUE_AWS_ROLE_NAME,roleId=env.CATALOGUE_AWS_ROLE_ID;
 if(typeof id!=="string"||!/^ASIA[A-Z0-9]{16}$/.test(id)||typeof secret!=="string"||!secret||typeof token!=="string"||!token||
   !Number.isFinite(expires)||expires<=now+60000||expires>now+43200000||typeof env.CATALOGUE_AWS_ACCOUNT_ID!=="string"||!/^\d{12}$/.test(env.CATALOGUE_AWS_ACCOUNT_ID)||
   typeof roleName!=="string"||!/^CatalogueStudio-[A-Za-z0-9+=,.@_-]{1,48}$/.test(roleName)||typeof roleId!=="string"||!/^AROA[A-Z0-9]{12,28}$/.test(roleId))fail();
 return {id,secret,token,expires,accountId:env.CATALOGUE_AWS_ACCOUNT_ID,roleName,roleId};
}
async function signAwsRequest({method,url,region,service,body,headers,credentials,now}){
 const target=new URL(url);
 if(target.protocol!=="https:"||target.search||target.hash||target.username||target.password)fail();
 const date=new Date(now).toISOString().replace(/[:-]|\.\d{3}/g,""),day=date.slice(0,8),payload=await sha(body);
 const signed={...headers,host:target.host,"x-amz-date":date,"x-amz-content-sha256":payload,"x-amz-security-token":credentials.token};
 const names=Object.keys(signed).sort(),canonical=names.map(k=>k+":"+signed[k].trim().replace(/\s+/g," ")+"\n").join("");
 const scope=day+"/"+region+"/"+service+"/aws4_request";
 const request=[method,target.pathname,"",canonical,names.join(";"),payload].join("\n");
 const toSign=["AWS4-HMAC-SHA256",date,scope,await sha(request)].join("\n");
 let key=encoder.encode("AWS4"+credentials.secret);
 for(const part of [day,region,service,"aws4_request"])key=await hmac(key,part);
 const signature=hex(await hmac(key,toSign));
 const {host,...out}=signed;
 return {...out,Authorization:"AWS4-HMAC-SHA256 Credential="+credentials.id+"/"+scope+", SignedHeaders="+names.join(";")+", Signature="+signature};
}
export function signAwsPost(input){return signAwsRequest({...input,method:"POST"})}
export function createAwsPilot(env,fetchAws=fetch,clock=Date.now){
 async function send(method,url,region,service,body,headers,format="json"){
  const now=clock(),credentials=awsCredentials(env,now);
  const signed=await signAwsRequest({method,url,region,service,body,headers,credentials,now});
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),30000);
  try{
   const response=await fetchAws(url,{method,headers:signed,...(method==="POST"?{body}:{}),redirect:"error",cache:"no-store",signal:abort.signal});
   if(!response.ok||!response.body)fail();
   const reader=response.body.getReader(),chunks=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();fail()}chunks.push(value)}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
   return format==="xml"?text:JSON.parse(text);
  }catch{fail()}finally{clearTimeout(timer)}
 }
 const post=(...args)=>send("POST",...args);
 async function checkLogging(){
  const raw=await send("GET","https://bedrock.ap-south-1.amazonaws.com/logging/modelinvocations","ap-south-1","bedrock","",{accept:"application/json"});
  // Only an empty response or explicit null means no invocation logging configured.
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).some(k=>k!=="loggingConfig")||(Object.hasOwn(raw,"loggingConfig")&&raw.loggingConfig!==null))fail();
 }
 async function checkIdentity(){
  const expected=awsCredentials(env,clock());
  const xml=await post("https://sts.ap-south-1.amazonaws.com/","ap-south-1","sts","Action=GetCallerIdentity&Version=2011-06-15",{"content-type":"application/x-www-form-urlencoded; charset=utf-8"},"xml");
  // STS Query API emits bounded XML with simple ASCII identity fields. Do not expand entities or accept ambiguous fields.
  if(typeof xml!=="string"||xml.length>16384||/<!|&/.test(xml))fail();
  const result=xml.match(/<GetCallerIdentityResult>\s*([\s\S]*?)\s*<\/GetCallerIdentityResult>/g);
  if(!result||result.length!==1||!/^\s*(?:<\?xml[^?]*\?>\s*)?<GetCallerIdentityResponse\b[^>]*>[\s\S]*<\/GetCallerIdentityResponse>\s*$/.test(xml))fail();
  const field=name=>{const matches=[...result[0].matchAll(new RegExp("<"+name+">([^<>]+)</"+name+">","g"))];if(matches.length!==1)fail();return matches[0][1]};
  const account=field("Account"),arn=field("Arn"),user=field("UserId"),prefix="arn:aws:sts::"+expected.accountId+":assumed-role/"+expected.roleName+"/";
  if(account!==expected.accountId||!arn.startsWith(prefix))fail();
  const session=arn.slice(prefix.length);
  if(!/^[A-Za-z0-9+=,.@_-]{2,64}$/.test(session)||user!==expected.roleId+":"+session)fail();
 }
 async function checkPlan(){
  await checkIdentity();
  const raw=await post("https://freetier.us-east-1.api.aws/","us-east-1","freetier","{}",{"content-type":"application/x-amz-json-1.0","x-amz-target":"AWSFreeTierService.GetAccountPlanState"});
  if(raw.accountId!==env.CATALOGUE_AWS_ACCOUNT_ID)fail();
  const value=raw.accountPlanExpirationDate;
  const timestamp=typeof value==="number"?value*1000:Date.parse(value);
  if(!Number.isFinite(timestamp))fail();
  const plan={...raw,accountPlanExpirationDate:new Date(timestamp).toISOString()};
  const checkedAt=clock();assertFreePlan(plan,checkedAt,checkedAt);
  return {plan,checkedAt,expiresAt:Math.min(timestamp,checkedAt+60000)};
 }
 return {checkIdentity,checkPlan,checkLogging,async invoke({profile,request}){
  if(profile.provider!=="bedrock"||!profile.enabled||request.provider!=="bedrock"||
    !Object.hasOwn(BEDROCK_MODELS,profile.mode)||BEDROCK_MODELS[profile.mode].id!==profile.model||request.modelId!==profile.model||
    typeof request.body!=="string"||request.body.length>1500000)fail();
  // Re-check account immediately before dispatch, including after quota reservation.
  await checkPlan();
  await checkLogging();
  return post("https://bedrock-runtime.ap-south-1.amazonaws.com/model/"+profile.model+"/invoke","ap-south-1","bedrock",request.body,{"content-type":"application/json",accept:"application/json"});
 }};
}

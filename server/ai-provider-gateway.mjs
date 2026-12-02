import {BEDROCK_MODELS,BEDROCK_LIMITS,assertFreePlan,prepareBedrockImage,parseBedrockProposal,prepareExtractionImage,parseExtractionProposal} from "./bedrock-extraction.mjs";

// Trusted server registry. Client requests may select only profile IDs, not URLs,
// arbitrary model names, API keys, plan evidence or quotas. New API families
// need an explicit adapter and tests; additional models need server approval.
const safeId=/^[a-z][a-z0-9-]{0,47}$/;
const modelPattern={gemini:/^gemini-[a-z0-9][a-z0-9.-]{0,94}$/,openai:/^gpt-[a-z0-9][a-z0-9.-]{0,94}$/};
const fail=message=>{throw Error(message)};
const providerLabels={bedrock:"AWS Bedrock",gemini:"Google Gemini",openai:"OpenAI"};
export function createProviderRegistry(config=[]){
  if(!Array.isArray(config)||config.length>20)fail("Invalid AI provider configuration.");
  const profiles=new Map();
  for(const p of config){
    if(!p||typeof p.id!=="string"||!safeId.test(p.id)||profiles.has(p.id)||!Object.hasOwn(providerLabels,p.provider)||
      typeof p.model!=="string"||typeof p.enabled!=="boolean"||
      !["synthetic-only","owner-approved"].includes(p.dataPolicy)||
      !Number.isSafeInteger(p.dailyRequests)||p.dailyRequests<1||p.dailyRequests>100||
      !Number.isSafeInteger(p.monthlyRequests)||p.monthlyRequests<p.dailyRequests||p.monthlyRequests>1000)
      fail("Invalid AI provider profile.");
    if(p.provider==="bedrock"){
      if(!Object.hasOwn(BEDROCK_MODELS,p.mode)||BEDROCK_MODELS[p.mode].id!==p.model)fail("Unapproved Bedrock model.");
    }else if(!modelPattern[p.provider].test(p.model))fail("Unapproved model identifier.");
    // Only copy explicit properties. Never expose or retain supplied secrets/URLs.
    profiles.set(p.id,Object.freeze({id:p.id,provider:p.provider,model:p.model,mode:p.provider==="bedrock"?p.mode:null,
      enabled:p.enabled,dataPolicy:p.dataPolicy,dailyRequests:p.dailyRequests,monthlyRequests:p.monthlyRequests}));
  }
  return Object.freeze({
    get(id){const p=profiles.get(id);if(!p?.enabled)fail("AI provider is not enabled.");return p},
    list(){return [...profiles.values()].map(({id,provider,model,enabled,dataPolicy})=>({id,provider,label:providerLabels[provider],model,enabled,dataPolicy}))}
  });
}
export async function prepareProviderImage(profile,input,entitlement,now=Date.now()){
  if(profile.provider==="bedrock"){
    const prepared=await prepareBedrockImage({...input,mode:profile.mode,plan:entitlement.plan,checkedAt:entitlement.checkedAt,now});
    return {...prepared,request:{provider:"bedrock",...prepared.request}};
  }
  const {context,base64,mime,prompt}=await prepareExtractionImage(input);
  const max=BEDROCK_LIMITS.maxTokens;
  if(profile.provider==="gemini")return {
    context,request:{provider:"gemini",modelId:profile.model,url:"https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(profile.model)+":generateContent",
      body:JSON.stringify({contents:[{role:"user",parts:[{inlineData:{mimeType:mime,data:base64}},{text:prompt}]}],
        generationConfig:{maxOutputTokens:max,responseMimeType:"application/json"}})}
  };
  if(profile.provider==="openai")return {
    context,request:{provider:"openai",modelId:profile.model,url:"https://api.openai.com/v1/responses",
      body:JSON.stringify({model:profile.model,store:false,max_output_tokens:max,input:[{role:"user",content:[{type:"input_text",text:prompt},{type:"input_image",image_url:"data:"+mime+";base64,"+base64,detail:"high"}]}],text:{format:{type:"json_object"}}})}
  };
  fail("Unsupported AI provider.");
}
function checkedUsage(inputTokens,outputTokens){
  if(!Number.isSafeInteger(inputTokens)||inputTokens<0||!Number.isSafeInteger(outputTokens)||outputTokens<0||outputTokens>BEDROCK_LIMITS.maxTokens)
    fail("Missing or invalid model usage.");
  return {inputTokens,outputTokens,estimatedUsd:null};
}
export function parseProviderProposal(profile,response,context){
  if(profile.provider==="bedrock")return parseBedrockProposal(response,context);
  let raw,usage;
  if(profile.provider==="gemini"){
    const candidates=response?.candidates;
    if(!Array.isArray(candidates)||candidates.length!==1||candidates[0].finishReason!=="STOP"||response.promptFeedback?.blockReason)
      fail("Incomplete or blocked model response.");
    if(response.modelVersion!==profile.model&&!response.modelVersion?.startsWith(profile.model+"-"))fail("Unexpected model response.");
    const parts=candidates[0].content?.parts;
    if(!Array.isArray(parts)||!parts.length||parts.some(p=>typeof p.text!=="string"||p.functionCall||p.executableCode))fail("Invalid model content.");
    raw=parts.filter(p=>p.thought!==true).map(p=>p.text).join("");
    const u=response.usageMetadata;
    // Include billed thinking tokens rather than treating reasoning as free.
    usage=checkedUsage(u?.promptTokenCount,Number.isSafeInteger(u?.candidatesTokenCount)?u.candidatesTokenCount+(u.thoughtsTokenCount??0):NaN);
  }else if(profile.provider==="openai"){
    if(response?.status!=="completed"||typeof response.model!=="string"||(response.model!==profile.model&&!response.model.startsWith(profile.model+"-")))
      fail("Incomplete or unexpected model response.");
    if(!Array.isArray(response.output)||response.output.some(o=>o.type!=="message"&&o.type!=="reasoning"))fail("Invalid model output.");
    const messages=response.output.filter(o=>o.type==="message");
    if(messages.length!==1||messages[0].role!=="assistant"||messages[0].status!=="completed"||!Array.isArray(messages[0].content)||
      messages[0].content.some(c=>c.type!=="output_text"||typeof c.text!=="string"))fail("Incomplete or refused model output.");
    raw=messages[0].content.map(c=>c.text).join("");
    usage=checkedUsage(response.usage?.input_tokens,response.usage?.output_tokens);
  }else fail("Unsupported AI provider.");
  return {proposal:parseExtractionProposal(raw,context),usage};
}

// Coordinator contract, not a deployed service. Implementations of verifyOwner,
// verifyEntitlement and reserveQuota MUST be server-owned and durable. No client
// claims, default transport, retry, fallback, quota refund or record writer.
export function createExtractionGateway({registry,verifyOwner,verifyEntitlement,reserveQuota,invoke,recordUsage,clock=Date.now}){
  for(const fn of [verifyOwner,verifyEntitlement,reserveQuota,invoke,recordUsage,clock])if(typeof fn!=="function")fail("AI gateway dependencies are not configured.");
  return async function extract({session,profileId,requestId,consent,input}){
    const owner=await verifyOwner(session);
    if(typeof owner!=="string"||!owner||consent!==true||typeof requestId!=="string"||!/^[A-Za-z0-9-]{16,64}$/.test(requestId))fail("Owner authorization and explicit consent are required.");
    const profile=registry.get(profileId);
    const source=await prepareExtractionImage(input);
    const entitlement=await verifyEntitlement({owner,profile,sourceHash:source.context.source.sha256});
    const now=clock();
    if(!entitlement||entitlement.allowed!==true||entitlement.zeroAdditionalCost!==true||
      !Number.isFinite(entitlement.checkedAt)||entitlement.checkedAt>now||now-entitlement.checkedAt>60000||
      !Number.isFinite(entitlement.expiresAt)||entitlement.expiresAt<=now)fail("Free allowance is not verified.");
    // Classification must be decided on the server by the approved policy,
    // not by a browser field. Unknown/private data is never sent to a
    // synthetic-only profile.
    if(profile.dataPolicy==="synthetic-only"&&entitlement.sourceClass!=="synthetic")fail("Provider is restricted to synthetic test sources.");
    if(profile.dataPolicy==="owner-approved"&&entitlement.sourceApproved!==true)fail("Source data policy is not approved.");
    if(profile.provider==="bedrock")assertFreePlan(entitlement.plan,entitlement.checkedAt,now);
    const {context,request}=await prepareProviderImage(profile,input,entitlement,now);
    if(context.source.sha256!==source.context.source.sha256)fail("Source changed during authorization.");
    const ticket=await reserveQuota({owner,profileId:profile.id,provider:profile.provider,requestId,sourceHash:context.source.sha256,
      dailyRequests:profile.dailyRequests,monthlyRequests:profile.monthlyRequests,maxOutputTokens:BEDROCK_LIMITS.maxTokens});
    if(ticket?.reserved!==true||typeof ticket.id!=="string"||!ticket.id)fail("Request limit reached or request already processed.");
    let result;
    try{
      // The transport is bound to the selected profile and uses its own
      // server-side credentials. A timeout or validation error never triggers
      // an automatic retry or another model.
      const response=await invoke({profile,request});
      result=parseProviderProposal(profile,response,context);
    }catch{
      await recordUsage({reservationId:ticket.id,status:"failed"});
      fail("AI extraction failed. Review manually; no automatic retry was sent.");
    }
    await recordUsage({reservationId:ticket.id,status:"completed",usage:result.usage});
    return {provider:profile.provider,model:profile.model,...result};
  };
}

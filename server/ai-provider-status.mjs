import {createProviderRegistry} from "./ai-provider-gateway.mjs";
import {quotaClient} from "./ai-quota.mjs";
const base={enabled:false,dataPolicy:"synthetic-only",dailyRequests:5,monthlyRequests:25};
const defaults=[
  {...base,id:"bedrock-standard",provider:"bedrock",mode:"standard",model:"mistral.ministral-3-8b-instruct"},
  {...base,id:"bedrock-advanced",provider:"bedrock",mode:"advanced",model:"qwen.qwen3-vl-235b-a22b"},
  {...base,id:"gemini-default",provider:"gemini",model:"gemini-3.1-flash-lite"},
  {...base,id:"openai-default",provider:"openai",model:"gpt-4.1-mini"}
];
export function providerStatus(env){
  // Example models are disabled, not a claim of actual entitlement.
  const profiles=createProviderRegistry(env.CATALOGUE_AI_PROFILES?JSON.parse(env.CATALOGUE_AI_PROFILES):defaults).list();
  const quotaConfigured=typeof env.CATALOGUE_AI_QUOTA?.idFromName==="function"&&typeof env.CATALOGUE_AI_QUOTA?.get==="function";
  return {profiles:profiles.map(p=>({id:p.id,provider:p.provider,label:p.label,model:p.model,dataPolicy:p.dataPolicy,
    configured:p.provider==="gemini"?typeof env.CATALOGUE_GEMINI_API_KEY==="string"&&!!env.CATALOGUE_GEMINI_API_KEY:
      p.provider==="openai"?typeof env.CATALOGUE_OPENAI_API_KEY==="string"&&!!env.CATALOGUE_OPENAI_API_KEY:false,
    available:false})),quotaConfigured,automaticExtraction:false};
}
export async function getProviderStatus(env,owner){
  const result=providerStatus(env);
  // An optional internal quota binding is read-only here; no new reservation.
  return {...result,usage:result.quotaConfigured?await quotaClient(env.CATALOGUE_AI_QUOTA).summary(owner):null};
}

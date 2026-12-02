// Server-only HTTP transport for provider adapters. No caller-supplied URL,
// no redirects, no automatic retry, bounded body, and no credential logging.
// Bedrock uses a separately reviewed IAM/SigV4 runtime (not configured here).
export function createHttpAITransport(env,fetchProvider=fetch){
 return async ({profile,request})=>{
  const provider=profile.provider;
  if(!profile.enabled||request.provider!==provider||request.modelId!==profile.model)throw Error("Provider unavailable.");
  let url,headers;
  if(provider==="gemini"){
   url="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(profile.model)+":generateContent";
   if(typeof env.CATALOGUE_GEMINI_API_KEY!=="string"||!env.CATALOGUE_GEMINI_API_KEY)throw Error("Provider not configured.");
   headers={"Content-Type":"application/json","x-goog-api-key":env.CATALOGUE_GEMINI_API_KEY};
  }else if(provider==="openai"){
   url="https://api.openai.com/v1/responses";
   if(typeof env.CATALOGUE_OPENAI_API_KEY!=="string"||!env.CATALOGUE_OPENAI_API_KEY)throw Error("Provider not configured.");
   headers={"Content-Type":"application/json",Authorization:"Bearer "+env.CATALOGUE_OPENAI_API_KEY};
  }else throw Error("Provider runtime unavailable.");
  if(request.url!==url||typeof request.body!=="string"||request.body.length>1500000)throw Error("Invalid provider request.");
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),30000);
  try{
   const response=await fetchProvider(url,{method:"POST",headers,body:request.body,redirect:"error",cache:"no-store",signal:abort.signal});
   if(!response.ok||!response.body)throw Error("Provider request failed.");
   const reader=response.body.getReader();let size=0;const chunks=[];
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();throw Error("Provider response exceeds limit.")}chunks.push(value)}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   return JSON.parse(new TextDecoder().decode(bytes));
  }catch{throw Error("Provider request failed.")}
  finally{clearTimeout(timer)}
 };
}

// One account-wide object, never one object per provider/owner. All reservation
// checks and inserts share a synchronous SQLite transaction. No browser access.
export class AIQuotaLedger {
  constructor(storage,clock=Date.now){
    this.storage=storage;this.sql=storage.sql;this.clock=clock;
    this.sql.exec("CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_id TEXT NOT NULL, provider TEXT NOT NULL, profile TEXT NOT NULL, source_hash TEXT NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('reserved','completed','failed')), input_tokens INTEGER, output_tokens INTEGER, estimated_usd REAL, UNIQUE(owner,request_id))");
    this.sql.exec("CREATE INDEX IF NOT EXISTS reservation_month ON reservations(month,provider,owner,profile)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS reservation_day ON reservations(day,provider,owner,profile)");
  }
  rows(query,...args){return this.sql.exec(query,...args).toArray()}
  count(query,...args){return this.rows(query,...args)[0].n}
  period(){
    const iso=new Date(this.clock()).toISOString();return {day:iso.slice(0,10),month:iso.slice(0,7)};
  }
  reserve({owner,profileId,provider,requestId,sourceHash,dailyRequests,monthlyRequests,maxOutputTokens}){
    if(typeof owner!=="string"||!/^[a-zA-Z0-9-]{1,64}$/.test(owner)||
      typeof profileId!=="string"||!/^[a-z][a-z0-9-]{0,47}$/.test(profileId)||
      !["bedrock","gemini","openai"].includes(provider)||typeof requestId!=="string"||!/^[A-Za-z0-9-]{16,64}$/.test(requestId)||
      typeof sourceHash!=="string"||!/^[a-f0-9]{64}$/.test(sourceHash)||
      !Number.isInteger(dailyRequests)||dailyRequests<1||dailyRequests>100||
      !Number.isInteger(monthlyRequests)||monthlyRequests<dailyRequests||monthlyRequests>1000||maxOutputTokens!==2048)
      throw Error("Invalid quota reservation.");
    const {day,month}=this.period();
    const id=crypto.randomUUID();
    return this.storage.transactionSync(()=>{
      if(this.rows("SELECT id FROM reservations WHERE owner=? AND request_id=?",owner,requestId).length)return {reserved:false,reason:"duplicate"};
      // Account-wide ceilings cannot be evaded by changing owner/profile/provider.
      // Pilot defaults: 10 daily, 50 monthly globally; 5/25 per provider.
      if(this.count("SELECT COUNT(*) AS n FROM reservations WHERE day=?",day)>=10||
        this.count("SELECT COUNT(*) AS n FROM reservations WHERE month=?",month)>=50||
        this.count("SELECT COUNT(*) AS n FROM reservations WHERE day=? AND provider=?",day,provider)>=5||
        this.count("SELECT COUNT(*) AS n FROM reservations WHERE month=? AND provider=?",month,provider)>=25||
        this.count("SELECT COUNT(*) AS n FROM reservations WHERE day=? AND owner=? AND profile=?",day,owner,profileId)>=dailyRequests||
        this.count("SELECT COUNT(*) AS n FROM reservations WHERE month=? AND owner=? AND profile=?",month,owner,profileId)>=monthlyRequests)
        return {reserved:false,reason:"quota"};
      this.sql.exec("INSERT INTO reservations(id,owner,request_id,provider,profile,source_hash,day,month,status) VALUES(?,?,?,?,?,?,?,?,'reserved')",id,owner,requestId,provider,profileId,sourceHash,day,month);
      return {reserved:true,id};
    });
  }
  complete({reservationId,status,usage}){
    if(typeof reservationId!=="string"||!/^[a-f0-9-]{36}$/.test(reservationId)||!["completed","failed"].includes(status))throw Error("Invalid quota completion.");
    let input=null,output=null,cost=null;
    if(status==="completed"){
      input=usage?.inputTokens;output=usage?.outputTokens;cost=usage?.estimatedUsd;
      if(!Number.isSafeInteger(input)||input<0||!Number.isSafeInteger(output)||output<0||output>2048||
        !(cost===null||(typeof cost==="number"&&Number.isFinite(cost)&&cost>=0)))throw Error("Invalid usage.");
    }
    return this.storage.transactionSync(()=>{
      if(this.rows("SELECT status FROM reservations WHERE id=?",reservationId)[0]?.status!=="reserved")return {updated:false};
      this.sql.exec("UPDATE reservations SET status=?,input_tokens=?,output_tokens=?,estimated_usd=? WHERE id=? AND status='reserved'",status,input,output,cost,reservationId);
      return {updated:true};
    });
  }
  summary(owner){
    if(typeof owner!=="string"||!/^[a-zA-Z0-9-]{1,64}$/.test(owner))throw Error("Invalid owner.");
    const {day,month}=this.period();
    return {period:"UTC",day,month,
      daily:this.count("SELECT COUNT(*) AS n FROM reservations WHERE day=? AND owner=?",day,owner),
      monthly:this.count("SELECT COUNT(*) AS n FROM reservations WHERE month=? AND owner=?",month,owner),
      providers:this.rows("SELECT provider,COUNT(*) AS requests,SUM(input_tokens) AS inputTokens,SUM(output_tokens) AS outputTokens,CASE WHEN COUNT(estimated_usd)=COUNT(*) THEN SUM(estimated_usd) ELSE NULL END AS estimatedUsd FROM reservations WHERE owner=? AND month=? GROUP BY provider",owner,month)};
  }
}
// Binding-only interface. Not mounted on a public URL or activated by this patch.
export class CatalogueAIQuota {
  constructor(ctx){this.ledger=new AIQuotaLedger(ctx.storage)}
  async fetch(request){
    if(request.method!=="POST")return Response.json({error:"Method unavailable"},{status:405});
    if(request.headers.get("Content-Type")!=="application/json")return Response.json({error:"Invalid request"},{status:400});
    // Trusted internal calls only; bound the body even if a caller is defective.
    try{
      const reader=request.body?.getReader();if(!reader)throw Error("Missing request");
      let size=0;const chunks=[];
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw Error("Request too large")}chunks.push(value)}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
      const data=JSON.parse(new TextDecoder().decode(bytes)),path=new URL(request.url).pathname;
      if(path==="/reserve")return Response.json(this.ledger.reserve(data));
      if(path==="/complete")return Response.json(this.ledger.complete(data));
      if(path==="/summary")return Response.json(this.ledger.summary(data.owner));
      return Response.json({error:"Unavailable"},{status:404});
    }catch{return Response.json({error:"Quota service unavailable"},{status:503})}
  }
}
export function quotaClient(binding){
  if(!binding||typeof binding.idFromName!=="function"||typeof binding.get!=="function")throw Error("Quota service is not configured.");
  const stub=binding.get(binding.idFromName("catalogue-ai-account-v1"));
  async function call(path,body){
    const response=await stub.fetch("https://quota.internal"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    if(!response.ok)throw Error("Quota service unavailable.");
    return response.json();
  }
  return {reserveQuota:body=>call("/reserve",body),recordUsage:async body=>{const r=await call("/complete",body);if(!r.updated)throw Error("Quota reservation unavailable.")},summary:owner=>call("/summary",{owner})};
}

// Pinned Tesseract.js 7 worker protocol; own the worker to terminate even during initialization.
export function recognizeLocalPage(image:Uint8Array,signal:AbortSignal,onProgress:(message:string)=>void):Promise<{text:string;limited:boolean}>{
 if(signal.aborted||!image.length||image.length>5*1024*1024)return Promise.reject(Error("Invalid or cancelled OCR image."));
 const root=new URL("/ocr/v7/",location.origin);
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL("worker.min.js",root));
  let finished=false,step=0,timer:ReturnType<typeof setTimeout>;
  const tasks=[
   {action:"load",payload:{options:{lstmOnly:true,corePath:new URL("tesseract-core-lstm.wasm.js",root).href,logging:false}}},
   {action:"loadLanguage",payload:{langs:["eng"],options:{langPath:root.href,cacheMethod:"none",gzip:true,lstmOnly:true}}},
   {action:"initialize",payload:{langs:["eng"],oem:1,config:{}}},
   {action:"setParameters",payload:{params:{tessedit_pageseg_mode:"3",preserve_interword_spaces:"1",user_defined_dpi:"150"}}},
   {action:"recognize",payload:{image,options:{},output:{text:true}}}
  ];
  const finish=(error?:Error,result?:{text:string;limited:boolean})=>{if(finished)return;finished=true;clearTimeout(timer);signal.removeEventListener("abort",abort);worker.terminate();if(error)reject(error);else resolve(result!)};
  const abort=()=>finish(Error("Local OCR cancelled."));
  const send=()=>{try{const task=tasks[step];onProgress(step<4?"Loading local English OCR engine...":"Recognizing selected page locally...");worker.postMessage({workerId:"catalogue-ocr",jobId:"ocr-"+step,...task})}catch{finish(Error("Local OCR request unavailable."))}};
  worker.onmessage=({data})=>{
   if(finished||data?.workerId!=="catalogue-ocr"||data?.jobId!=="ocr-"+step||data?.action!==tasks[step].action)return;
   if(data.status==="progress"){if(step===4&&Number.isFinite(data.data?.progress))onProgress("Recognizing selected page locally: "+Math.round(Math.max(0,Math.min(1,data.data.progress))*100)+"%");return}
   if(data.status!=="resolve"){finish(Error("Local OCR failed. Inspect the original page manually."));return}
   if(step===4){const text=data.data?.text;if(typeof text!=="string"){finish(Error("Invalid OCR result."));return}finish(undefined,{text:text.slice(0,12000).trim(),limited:text.length>12000});return}
   step++;send();
  };
  worker.onerror=event=>{event.preventDefault();finish(Error("Local OCR engine unavailable."))};
  worker.onmessageerror=()=>finish(Error("Local OCR response unavailable."));
  signal.addEventListener("abort",abort,{once:true});timer=setTimeout(()=>finish(Error("Local OCR timed out. Use manual review.")),45000);
  if(signal.aborted)abort();else send();
 });
}

/// <reference types="vite/client" />
import { getDocument, GlobalWorkerOptions, AnnotationMode } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
GlobalWorkerOptions.workerSrc=workerUrl;
export const MAX_PDF_PAGES=10;
export async function openLocalPdf(source:Blob){
 if(!source.size||source.size>10*1024*1024)throw Error("Choose a PDF up to 10 MiB.");
 const data=new Uint8Array(await source.arrayBuffer());
 if(new TextDecoder().decode(data.subarray(0,5))!=="%PDF-")throw Error("This file is not a supported PDF.");
 const task=getDocument({data,stopAtErrors:true,useWorkerFetch:false,useWasm:false,
  enableXfa:false,disableWorkerRendering:true,maxImageSize:4000000,canvasMaxAreaInBytes:16000000,
  isOffscreenCanvasSupported:false,isImageDecoderSupported:false,useSystemFonts:true,disableFontFace:true});
 task.onPassword=()=>{void task.destroy()};
 let doc:PDFDocumentProxy;
 let timeout:ReturnType<typeof setTimeout>|undefined;
 try{
  doc=await Promise.race([task.promise,new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error("PDF opening timed out.")),15000)})]);
  if(doc.numPages<1||doc.numPages>MAX_PDF_PAGES)throw Error("Local inspection supports up to 10 PDF pages. Use manual review for larger files.");
 }catch(error){await task.destroy();throw error}
 finally{clearTimeout(timeout)}
 return {
  pages:doc.numPages,
  async read(pageNumber:number,canvas:HTMLCanvasElement,ocrResolution=false){
   if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>doc.numPages)throw Error("Invalid page number.");
   const page=await doc.getPage(pageNumber);
   const viewport0=page.getViewport({scale:1});
   if(!Number.isFinite(viewport0.width)||!Number.isFinite(viewport0.height)||viewport0.width<=0||viewport0.height<=0)throw Error("Unsupported page dimensions.");
   const scale=ocrResolution?Math.min(3,2200/Math.max(viewport0.width,viewport0.height),Math.sqrt(3000000/(viewport0.width*viewport0.height))):Math.min(1.5,1200/Math.max(viewport0.width,viewport0.height),Math.sqrt(1000000/(viewport0.width*viewport0.height)));
   const viewport=page.getViewport({scale});
   canvas.width=Math.max(1,Math.floor(viewport.width));canvas.height=Math.max(1,Math.floor(viewport.height));
   const render=page.render({canvas,viewport,annotationMode:AnnotationMode.DISABLE,background:"#ffffff"});
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
    await Promise.race([render.promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>{render.cancel();reject(Error("Page rendering timed out."))},15000)})]);
    clearTimeout(timer);
    const stream=page.streamTextContent().getReader();
    let value="",limited=false;
    try{
     const extract=async()=>{
      for(;;){
       const {done,value:chunk}=await stream.read();
       if(done)return;
       for(const item of chunk.items){if(!("str" in item))continue;
        const next=item.str+(item.hasEOL?"\n":" ");
        if(value.length+next.length>12000){limited=true;return}
        value+=next;
       }
      }
     };
     await Promise.race([extract(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("Text extraction timed out.")),15000)})]);
    }finally{clearTimeout(timer);await stream.cancel().catch(()=>{});stream.releaseLock()}
    return {text:value.trim(),limited};
   }finally{clearTimeout(timer);page.cleanup()}
  },
  async close(){await task.destroy()}
 };
}

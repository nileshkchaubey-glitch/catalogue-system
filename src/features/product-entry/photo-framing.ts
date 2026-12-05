// Conservative catalogue framing, not AI segmentation. Never stretch pixels.
// Only trim when the entire perimeter is nearly white and the detected content
// is safely inset. Ambiguous or full-bleed photos keep their full bounds.
export type PhotoBounds = { x:number; y:number; width:number; height:number };
export function catalogueBounds(bitmap: ImageBitmap): PhotoBounds {
  const full = { x:0,y:0,width:bitmap.width,height:bitmap.height };
  if (Math.min(bitmap.width,bitmap.height)<64) return full;
  const sample = document.createElement("canvas");
  const scale = Math.min(1,256/Math.max(bitmap.width,bitmap.height));
  sample.width = Math.max(1,Math.round(bitmap.width*scale));
  sample.height = Math.max(1,Math.round(bitmap.height*scale));
  const ctx = sample.getContext("2d",{alpha:false,willReadFrequently:true});
  if (!ctx) return full;
  try {
    const w=sample.width,h=sample.height;
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);ctx.drawImage(bitmap,0,0,w,h);
    const data=ctx.getImageData(0,0,w,h).data;
    let left=w, right=-1, top=h, bottom=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      if (Math.min(data[i],data[i+1],data[i+2])>=245) continue;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    const padX=Math.max(2,Math.ceil(w*.05)),padY=Math.max(2,Math.ceil(h*.05));
    if(right<left||bottom<top||left<padX||top<padY||right>=w-padX||bottom>=h-padY) return full;
    if(right-left+1<w*.12||bottom-top+1<h*.12) return full;
    // Limit trimming to 25% per edge, and retain a 5% source margin.
    const x=Math.floor(Math.min(left-padX,w*.25)*bitmap.width/w);
    const y=Math.floor(Math.min(top-padY,h*.25)*bitmap.height/h);
    const endX=Math.ceil(Math.max(right+1+padX,w*.75)*bitmap.width/w);
    const endY=Math.ceil(Math.max(bottom+1+padY,h*.75)*bitmap.height/h);
    return {x,y,width:Math.min(bitmap.width,endX)-x,height:Math.min(bitmap.height,endY)-y};
  } finally { sample.width=sample.height=0; }
}

export function drawCataloguePhoto(bitmap:ImageBitmap,canvas:HTMLCanvasElement,edge:number,bounds?:PhotoBounds) {
  const area=bounds??{x:0,y:0,width:bitmap.width,height:bitmap.height};
  const scale=Math.min(1,edge/Math.max(area.width,area.height));
  if(bounds){
    const side=Math.max(1,Math.round(Math.max(area.width,area.height)*scale));
    canvas.width=canvas.height=side;
  }else{
    canvas.width=Math.max(1,Math.round(area.width*scale));
    canvas.height=Math.max(1,Math.round(area.height*scale));
  }
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw Error("Photo processing is unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  const fit=Math.min(canvas.width/area.width,canvas.height/area.height)*(bounds?.width?0.92:1);
  const w=area.width*fit,h=area.height*fit;
  ctx.drawImage(bitmap,area.x,area.y,area.width,area.height,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
}

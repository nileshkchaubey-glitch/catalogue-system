export type PhotoAdjustment = { turns:number; zoom:number; x:number; y:number };
export const defaultAdjustment: PhotoAdjustment = {turns:0,zoom:1,x:0,y:0};

export function drawAdjustedPhoto(bitmap:ImageBitmap,canvas:HTMLCanvasElement,edge:number,settings:PhotoAdjustment) {
  const side=Math.max(1,Math.min(edge,Math.max(bitmap.width,bitmap.height)));
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw Error("Photo processing is unavailable.");
  const quarter=((settings.turns%4)+4)%4;
  const rotated=quarter%2===1;
  const scale=side/Math.max(bitmap.width,bitmap.height)*settings.zoom;
  const w=bitmap.width*scale,h=bitmap.height*scale;
  const horizontal=rotated?h:w,vertical=rotated?w:h;
  ctx.fillStyle="#fff";ctx.fillRect(0,0,side,side);
  ctx.translate(side/2+settings.x*Math.max(0,horizontal-side)/2,side/2+settings.y*Math.max(0,vertical-side)/2);
  ctx.rotate(quarter*Math.PI/2);
  ctx.drawImage(bitmap,-w/2,-h/2,w,h);
}
export async function encodeAdjustment(bitmap:ImageBitmap,settings:PhotoAdjustment) {
  const canvas=document.createElement("canvas");
  const encode=(edge:number,quality:number)=>{
    drawAdjustedPhoto(bitmap,canvas,edge,settings);
    return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Photo could not be saved.")),"image/jpeg",quality));
  };
  try {
    let image=await encode(1600,.86);
    if(image.size>900*1024)image=await encode(1400,.8);
    if(image.size>900*1024)image=await encode(1100,.76);
    return {image,thumb:await encode(120,.76)};
  }finally{canvas.width=canvas.height=0;}
}

import { useEffect,useRef,useState } from "react";
import { RotateCcw,RotateCw,Crop,Check } from "lucide-react";
import { Dialog } from "../../ui";
import { defaultAdjustment,drawAdjustedPhoto,encodeAdjustment } from "./photo-adjustment";
import type { PhotoAdjustment } from "./photo-adjustment";

export function PhotoAdjustEditor({source,initial,close,apply}:{
  source:Blob;initial?:PhotoAdjustment;close:()=>void;
  apply:(result:{image:Blob;thumb:Blob},settings:PhotoAdjustment)=>Promise<void>;
}){
  const [settings,setSettings]=useState<PhotoAdjustment>(initial??defaultAdjustment);
  const [bitmap,setBitmap]=useState<ImageBitmap>();
  const [saving,setSaving]=useState(false);
  const busy=useRef(false),preview=useRef<HTMLCanvasElement>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    let cancelled=false;
    let loaded:ImageBitmap|undefined;
    void createImageBitmap(source).then(value=>{
      if(cancelled){value.close();return;}
      loaded=value;setBitmap(value);
    }).catch(()=>{if(!cancelled)setError("Could not open this photo.");});
    return()=>{cancelled=true;loaded?.close();};
  },[source]);
  useEffect(()=>{
    if(bitmap&&preview.current)drawAdjustedPhoto(bitmap,preview.current,420,settings);
  },[bitmap,settings]);
  function cancel(){if(!busy.current)close();}
  async function save(){
    if(!bitmap||busy.current)return;
    busy.current=true;setSaving(true);setError("");
    try{await apply(await encodeAdjustment(bitmap,settings),settings);close();}
    catch(e){setError(e instanceof Error?e.message:"Could not save photo adjustment.");}
    finally{busy.current=false;setSaving(false);}
  }
  function patch(next:Partial<PhotoAdjustment>){setSettings(old=>({...old,...next}));}
  return <Dialog title="Edit photo" className="photo-adjust-dialog" layoutKey="photo-adjust" close={cancel}>
    <div className="photo-adjust-body" onKeyDown={e=>{if(e.ctrlKey||e.metaKey)e.stopPropagation();}}>
      <div className="photo-adjust-preview"><canvas ref={preview} role="img" aria-label="Adjusted photo preview"/></div>
      <div className="photo-adjust-tools">
        <button className="secondary" type="button" disabled={saving||!bitmap} onClick={()=>patch({turns:settings.turns-1,x:0,y:0})}><RotateCcw size={18} aria-hidden="true"/>Left</button>
        <button className="secondary" type="button" disabled={saving||!bitmap} onClick={()=>patch({turns:settings.turns+1,x:0,y:0})}><RotateCw size={18} aria-hidden="true"/>Right</button>
        <button className="secondary" type="button" disabled={saving||!bitmap} onClick={()=>setSettings(defaultAdjustment)}>Reset</button>
      </div>
      <label><span><Crop size={16} aria-hidden="true"/>Crop zoom <b>{settings.zoom.toFixed(1)}x</b></span><input type="range" aria-label="Crop zoom" min="1" max="3" step=".1" value={settings.zoom} disabled={saving||!bitmap} onChange={e=>patch({zoom:Number(e.target.value)})}/></label>
      {settings.zoom>1&&<div className="photo-adjust-position">
        <label>Left / right<input type="range" aria-label="Horizontal crop position" min="-1" max="1" step=".1" value={settings.x} disabled={saving} onChange={e=>patch({x:Number(e.target.value)})}/></label>
        <label>Up / down<input type="range" aria-label="Vertical crop position" min="-1" max="1" step=".1" value={settings.y} disabled={saving} onChange={e=>patch({y:Number(e.target.value)})}/></label>
      </div>}
      {error&&<p role="alert">{error}</p>}
      <footer className="photo-adjust-actions"><button className="secondary" type="button" disabled={saving} onClick={cancel}>Cancel</button><button className="primary" type="button" disabled={saving||!bitmap} onClick={()=>void save()}><Check size={18} aria-hidden="true"/>{saving?"Applying...":"Apply"}</button></footer>
    </div>
  </Dialog>;
}

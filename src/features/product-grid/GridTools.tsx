import { useEffect, useRef, useState } from "react";
import { ImagePlus, ImageUp, Undo2 } from "lucide-react";
import { Dialog } from "../../ui";
import { validPrice, cleanPriceInput } from "../../pricing";
import type { Line } from "./grid";

export function GridPhoto({row,onFile,preview,undo}:{row:Line;undo:()=>void;onFile:(file:File)=>void;preview:(url:string)=>void}) {
  const [src,show]=useState("");
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(!row.file){show("");return}
    const url=URL.createObjectURL(row.file);show(url);
    return ()=>URL.revokeObjectURL(url);
  },[row.file]);
  const url=src||row.photo, title=[row.name,row.brand,row.size].filter(Boolean).join(" · ") || "new product";
  return <div className="pg-photo">
    <input ref={input} type="file" hidden accept="image/jpeg,image/webp,image/png"
      onChange={e=>{if(e.target.files?.[0])onFile(e.target.files[0]);e.target.value=""}}/>
    <button className="pg-shot" data-empty={!url} title={url?"Preview photo":"Drop image here or choose a file"} aria-label={(url?"Preview photo for ":"Drop or add photo for ")+title}
      onClick={()=>url?preview(url):input.current?.click()}>
      {url?<img src={url} draggable={false} loading="lazy" alt=""/>:<><ImageUp size={17}/><span>Drop</span></>}
    </button>
    {row.file && <button className="pg-undo" aria-label={"Undo photo for "+title} title="Undo photo change" onClick={undo}><Undo2 size={14}/></button>}
    {url && <button className="pg-replace" title="Replace photo" aria-label={"Replace photo for "+title}
      onClick={()=>input.current?.click()}><ImagePlus size={14}/></button>}
  </div>;
}

export function Membership({line,options,close,apply}:{line:Line;options:string[];close:()=>void;apply:(names:string[])=>void}){
  const [value,set]=useState(line.catalogues);
  const [q,find]=useState("");
  const matches=options.filter(n=>n.toLowerCase().includes(q.trim().toLowerCase()));
  return <Dialog title="Choose catalogues" close={close}>
    <div className="pg-editor">
      <b>{line.name || "New product"} · All sizes</b>
      {options.length?<><input type="search" placeholder="Search catalogues" aria-label="Search catalogues" value={q} onChange={e=>find(e.target.value)}/>
        <div className="pg-checks">{!matches.length && <p role="status">No matching catalogues. Try another name.</p>}
          {matches.map(n=>
          <label key={n}><input type="checkbox" checked={value.includes(n)} onChange={e=>set(e.target.checked?[...value,n]:value.filter(v=>v!==n))}/>{n}</label>)}</div></>:
        <p>Create a catalogue in Catalogue builder first.</p>}
      <footer><button className="secondary" onClick={close}>Cancel</button><button className="primary" onClick={()=>apply(value)}>Apply selection</button></footer>
    </div>
  </Dialog>;
}

export function BulkEditor({count,products,categories,options,close,apply}:{
  count:number;products:number;categories:string[];options:string[];close:()=>void;
  apply:(category:string,catalogue:string,remove:boolean,rate:string)=>void
}){
  const [category,setCategory]=useState(""),[catalogue,setCatalogue]=useState("");
  const [remove,setRemove]=useState(false),[rate,setRate]=useState("");
  const price=cleanPriceInput(rate);
  return <Dialog title="Bulk edit" close={close}>
    <div className="pg-editor">
      <b>{count} selected {count===1?"size":"sizes"} · {products} {products===1?"product":"products"}</b>
      <p>Category and catalogue changes apply to every size of these products.</p>
      <label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>
        <option value="">Keep current categories</option>{categories.map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Catalogue<select value={catalogue} onChange={e=>setCatalogue(e.target.value)}>
        <option value="">Keep current catalogues</option>{options.map(n=><option key={n}>{n}</option>)}</select></label>
      {catalogue && <label>Action<select value={remove?"remove":"add"} onChange={e=>setRemove(e.target.value==="remove")}>
        <option value="add">Add to catalogue</option><option value="remove">Remove from catalogue</option></select></label>}
      <label>Selling rate for selected sizes only (₹)<input value={rate} inputMode="decimal" placeholder="Keep current rates" onChange={e=>setRate(e.target.value)}/></label>
      {rate && !validPrice(price) && <strong role="alert">Enter a positive rate with up to two decimal places.</strong>}
      <footer><button className="secondary" onClick={close}>Cancel</button>
        <button className="primary" disabled={(!category&&!catalogue&&!rate)||!!rate&&!validPrice(price)} onClick={()=>apply(category,catalogue,remove,price)}>Apply to sheet</button></footer>
    </div>
  </Dialog>;
}

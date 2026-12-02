import {useState} from "react";
import type {RefObject} from "react";
import {DndContext, PointerSensor, KeyboardSensor, useSensors,useSensor,useDraggable,useDroppable,DragOverlay,pointerWithin,rectIntersection} from "@dnd-kit/core";
import type {CollisionDetection,DragEndEvent} from "@dnd-kit/core";
import {CategoryLabel} from "./ui";
import {english,fullCatalog,variantsOf} from "./model";
import type {Family,Workspace} from "./model";

const collision:CollisionDetection=args=>{const hits=pointerWithin(args);return hits.length?hits:args.pointerCoordinates?[]:rectIntersection(args)};
function ProductCard({family,selected,departments,busy,move}:{family:Family;selected:boolean;departments:Workspace["departments"];busy:boolean;move:()=>void}){
  const {attributes,listeners,setNodeRef,setActivatorNodeRef,isDragging}=useDraggable({id:family.id,data:{selected},disabled:busy});
  const variants=variantsOf(family);
  const ready=variants.filter(v=>v.ready).length;
  return <article ref={setNodeRef} className="builder-product" data-dragging={isDragging}>
    {variants.find(v=>v.photo)?.photo?<img loading="lazy" draggable={false} src={variants.find(v=>v.photo)!.photo} alt=""/>:<span className="builder-no-photo">No photo</span>}
    <div className="builder-product-info"><strong>{family.name}</strong><CategoryLabel category={family.category} departments={departments}/><small data-tone={ready===variants.length?"success":ready?"pending":"missing"}>{ready}/{variants.length} ready</small></div>
    <div className="builder-product-actions"><button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className="secondary builder-grip" aria-label={"Drag "+family.name} disabled={busy}>Move</button><button type="button" className="secondary" disabled={busy} aria-label={(selected?"Remove ":"Add ")+family.name} onClick={move}>{selected?"Remove":"Add"}</button></div>
  </article>;
}
function Lane({id,title,count,children,busy}:{id:string;title:string;count:number;children:React.ReactNode;busy:boolean}){
 const {setNodeRef,isOver}=useDroppable({id,disabled:busy});
 return <section className="builder-lane" data-over={isOver} ref={setNodeRef}><header><h3>{title}</h3><span>{count}</span></header>{children}</section>;
}

export function CollectionBuilder({workspace,current,onSave,onShare,close,cancel,formRef}:{workspace:Workspace;current?:string;onSave:(name:string,ids:string[])=>Promise<void>;onShare?:(name:string)=>void;close:()=>void;cancel:()=>void;formRef:RefObject<HTMLFormElement|null>}){
 const [name,N]=useState(current||"");
 const [ids,I]=useState(()=>workspace.families.filter(f=>current&&f.collections.includes(current)).map(f=>f.id));
 const [find,F]=useState("");const [category,C]=useState("");const [readyOnly,R]=useState(false);
 const [limit,L]=useState(24);const [selectedLimit,SL]=useState(24);
 const [busy,B]=useState(false);const [issue,E]=useState("");const [active,A]=useState("");const [preview,P]=useState(false);
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:7}}),useSensor(KeyboardSensor));
 const selected=workspace.families.filter(f=>ids.includes(f.id));
 const available=workspace.families.filter(f=>!ids.includes(f.id)&&(!category||f.category===category)&&(!readyOnly||f.variants.some(v=>v.ready))&&[f.name,f.category,...f.variants.flatMap(v=>[v.brand||"",v.variant])].join(" ").toLowerCase().includes(find.trim().toLowerCase()));
 const buyerItems=selected.flatMap(variantsOf).filter(v=>v.ready);
 const initial=workspace.families.filter(f=>current&&f.collections.includes(current)).map(f=>f.id);
 const dirty=name!== (current||"")||ids.length!==initial.length||ids.some(id=>!initial.includes(id));
 function move(id:string,to:string){I(old=>to==="builder-selected"?[...new Set([...old,id])]:old.filter(x=>x!==id))}
 function end(e:DragEndEvent){A("");if(!busy&&e.over&&["builder-selected","builder-library"].includes(String(e.over.id)))move(String(e.active.id),String(e.over.id))}
 async function submit(share=false){
  if(busy)return;const n=name.trim();
  if(!n||!english(n)){E("Enter a collection name in English.");return;}
  if(!current&&[fullCatalog,...workspace.collections].some(g=>g.toLowerCase()===n.toLowerCase())){E("Choose a different collection name.");return;}
  if(share&&!buyerItems.length){E("Verify at least one variant before sharing.");return;}
  B(true);E("");
  try{await onSave(n,selected.map(f=>f.id));if(share&&onShare)onShare(n);else close();}catch(e){E(e instanceof Error?e.message:"Could not save the collection.");}finally{B(false)}
 }
 const activeFamily=workspace.families.find(f=>f.id===active);
 return <form className="collection-builder fields" ref={formRef} noValidate onSubmit={e=>{e.preventDefault();void submit()}} data-dirty={dirty} data-working={busy}>
   <div className="builder-intro"><div><p className="smart-eyebrow">VISUAL CATALOGUE BUILDER</p><h2>Assemble your collection</h2><p>Drag products into or out of your collection, or use Add and Remove. Only verified sizes appear in buyer links.</p></div><div className="builder-counts"><span>{selected.length} products</span><span data-tone="success">{buyerItems.length} ready sizes</span></div></div>
   <label>Collection name<input required maxLength={100} readOnly={!!current} disabled={busy} value={name} data-field-state={!name.trim()?"missing":english(name)?"filled":"invalid"} placeholder="Enter collection name" onChange={e=>N(e.target.value)}/></label>
   <DndContext sensors={sensors} collisionDetection={collision} onDragStart={e=>A(String(e.active.id))} onDragEnd={end} onDragCancel={()=>A("")}>
    <div className="builder-layout">
     <Lane id="builder-library" title="Product library" count={available.length} busy={busy}>
      <div className="builder-filter"><input aria-label="Find products" placeholder="Search product, brand or size" value={find} onChange={e=>{F(e.target.value);L(24)}}/><select aria-label="Filter builder category" value={category} onChange={e=>{C(e.target.value);L(24)}}><option value="">All categories</option>{Object.values(workspace.departments).flat().map(c=><option key={c}>{c}</option>)}</select><label className="check"><input type="checkbox" checked={readyOnly} onChange={e=>{R(e.target.checked);L(24)}}/>Ready products only</label></div>
      <div className="builder-list">{available.slice(0,limit).map(f=><ProductCard key={f.id} family={f} selected={false} departments={workspace.departments} busy={busy} move={()=>move(f.id,"builder-selected")}/>)}
      {!available.length&&<div className="smart-empty">No matching products. Drop selected products here to remove them.</div>}</div>
      <div className="top-actions"><button type="button" className="secondary" disabled={busy||!available.length} onClick={()=>I(old=>[...new Set([...old,...available.map(f=>f.id)])])}>Add all matches</button>{available.length>limit&&<button type="button" className="secondary" onClick={()=>L(x=>x+24)}>Show more</button>}</div>
     </Lane>
     <Lane id="builder-selected" title="My collection" count={selected.length} busy={busy}>
      <div className="builder-list">{selected.slice(0,selectedLimit).map(f=><ProductCard key={f.id} family={f} selected departments={workspace.departments} busy={busy} move={()=>move(f.id,"builder-library")}/>)}
       {!selected.length&&<div className="smart-empty">Drop products here to build your catalogue.</div>}</div>
      {selected.length>selectedLimit&&<button type="button" className="secondary" onClick={()=>SL(x=>x+24)}>Show more</button>}
      <small className="muted">Uses the saved product-library order. Independent collection ordering is not yet available.</small>
     </Lane>
    </div>
    <DragOverlay dropAnimation={null}>{activeFamily?<div className="builder-drag-preview">{activeFamily.name}</div>:null}</DragOverlay>
   </DndContext>
   <section className="builder-preview"><header><div><h3>Buyer link preview</h3><small>Verified sizes only. Public catalogue links do not include private rates, notes or product photos in the current sharing format.</small></div><button type="button" className="secondary" aria-expanded={preview} onClick={()=>P(v=>!v)}>{preview?"Hide preview":"Show preview"}</button></header>
   {preview&&<><div className="builder-preview-items">{buyerItems.slice(0,100).map(v=><div key={v.id}><b>{v.name}</b><small>{[v.category,v.brand,v.variant,v.unit].filter(Boolean).join(" / ")}</small></div>)}</div>{!buyerItems.length&&<p>No verified sizes yet.</p>}{buyerItems.length>100&&<small>First 100 of {buyerItems.length} verified sizes shown.</small>}</>}
   </section>
   {issue&&<p role="alert">{issue}</p>}
   <footer className="builder-footer"><small>{dirty?"Unsaved changes":"No changes"}</small><button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button><button className="primary" disabled={busy}>Save collection</button>{onShare&&<button type="button" className="primary" disabled={busy||!buyerItems.length} onClick={()=>void submit(true)}>Save & Share</button>}</footer>
 </form>;
}

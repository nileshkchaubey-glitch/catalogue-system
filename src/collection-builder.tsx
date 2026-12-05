import {useState,useCallback} from "react";
import type {RefObject} from "react";
import {DndContext, KeyboardSensor, useSensors,useSensor,useDraggable,useDroppable,DragOverlay,pointerWithin,rectIntersection} from "@dnd-kit/core";
import type {CollisionDetection,DragEndEvent} from "@dnd-kit/core";
import {CategoryLabel} from "./ui";
import {english,fullCatalog,variantsOf} from "./model";
import type {Family,Workspace} from "./model";
import {collectionCopyName,orderedCollectionFamilies} from "../shared/collection-order.mjs";
import {arrayMove} from "@dnd-kit/sortable";
import {GripPointerSensor} from "./grip-pointer-sensor";
import {confirmAction} from "./confirm";
import { MobileSectionNav } from "./mobile-section-nav";
import { GripVertical, Plus, Minus } from "lucide-react";

const collision:CollisionDetection=args=>{const hits=args.pointerCoordinates?pointerWithin(args):rectIntersection(args);return [...hits].sort((a,b)=>Number(String(b.id).startsWith("order:"))-Number(String(a.id).startsWith("order:")))};
function ProductCard({family,selected,departments,busy,move,position,earlier,later}:{family:Family;selected:boolean;departments:Workspace["departments"];busy:boolean;move:()=>void;position?:number;earlier?:()=>void;later?:()=>void}){
  const {attributes,listeners,setNodeRef,setActivatorNodeRef,isDragging}=useDraggable({id:family.id,data:{selected},disabled:busy});
  const {setNodeRef:setDropRef,isOver}=useDroppable({id:"order:"+family.id,disabled:busy||!selected,data:{orderId:family.id}});
  const registerCard=useCallback((node:HTMLElement|null)=>{setNodeRef(node);setDropRef(node)},[setNodeRef,setDropRef]);
  const variants=variantsOf(family);
  const ready=variants.filter(v=>v.ready).length;
  return <article ref={registerCard} className="builder-product" data-family-id={family.id} data-dragging={isDragging} data-order-over={selected&&isOver}>
    {variants.find(v=>v.photo)?.photo?<img loading="lazy" draggable={false} src={variants.find(v=>v.photo)!.photo} alt=""/>:<span className="builder-no-photo">No photo</span>}
    <div className="builder-product-info"><strong>{position!==undefined&&<span className="builder-position">{position}. </span>}{family.name}</strong><CategoryLabel category={family.category} departments={departments}/><small data-tone={ready===variants.length?"success":ready?"pending":"missing"}>{ready}/{variants.length} ready</small></div>
    <div className="builder-product-actions"><button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className="secondary builder-grip" aria-label={"Drag "+family.name} disabled={busy}><GripVertical size={17} aria-hidden="true"/><span className="builder-action-text">Drag</span></button><button type="button" className="secondary" disabled={busy} data-builder-membership aria-label={(selected?"Remove ":"Add ")+family.name} onClick={move}>{selected?<Minus size={18} aria-hidden="true"/>:<Plus size={18} aria-hidden="true"/>}<span className="builder-action-text">{selected?"Remove":"Add"}</span></button>{selected&&<div className="builder-order-buttons"><button type="button" className="secondary" disabled={busy||!earlier} onClick={earlier} aria-label={"Move "+family.name+" earlier"}>↑</button><button type="button" className="secondary" disabled={busy||!later} onClick={later} aria-label={"Move "+family.name+" later"}>↓</button></div>}</div>
  </article>;
}
function Lane({id,title,count,children,busy}:{id:string;title:string;count:number;children:React.ReactNode;busy:boolean}){
 const {setNodeRef,isOver}=useDroppable({id,disabled:busy});
 return <section className="builder-lane" data-over={isOver} ref={setNodeRef} data-builder-lane={id} tabIndex={-1} aria-label={title}><header><h3>{title}</h3><span>{count}</span></header>{children}</section>;
}

type DraftIntent = "save" | "publish" | "remove";
export function CollectionBuilder({workspace,current,copyFrom,draftId,initialFamilyIds,onSave,onDraftAction,onShare,close,cancel,formRef}: {
  workspace: Workspace;
  current?: string;
  copyFrom?: string;
  draftId?: string;
  initialFamilyIds?: string[];
  onSave: (name:string,ids:string[])=>Promise<void>;
  onDraftAction: (intent:DraftIntent,name:string,ids:string[])=>Promise<void>;
  onShare?: (name:string)=>void;
  close: ()=>void;
  cancel: ()=>void;
  formRef: RefObject<HTMLFormElement|null>;
}) {
 const item = workspace.collectionDrafts?.find(draft => draft.id === draftId);
 const isDraft = !!(copyFrom || draftId);
 const [initialName] = useState(() => item?.name ?? (copyFrom ? collectionCopyName(workspace,copyFrom) : current || ""));
 const [initial] = useState(() => item?.familyIds ??
   ((current || copyFrom) ? orderedCollectionFamilies(workspace,(current || copyFrom)!).map(f => f.id) : initialFamilyIds ?? []));
 const [name,N] = useState(initialName);
 const [ids,I] = useState(initial);
 const [find,F]=useState("");const [category,C]=useState("");const [readyOnly,R]=useState(false);
 const [limit,L]=useState(24);const [selectedLimit,SL]=useState(24);
 const [busy,B]=useState(false);const [issue,E]=useState("");const [active,A]=useState("");const [preview,P]=useState(false);
 const sensors=useSensors(useSensor(GripPointerSensor,{distance:7}),useSensor(KeyboardSensor));
 const [movement, setMovement] = useState("");
 const [destination, setDestination] = useState("");
 const byId=new Map(workspace.families.map(f=>[f.id,f]));
 const selected=ids.flatMap(id=>{const family=byId.get(id);return family?[family]:[]});
 const selectedIds = new Set(ids);
 const available=workspace.families.filter(f=>!selectedIds.has(f.id)&&(!category||f.category===category)&&(!readyOnly||f.variants.some(v=>v.ready))&&[f.name,f.category,...f.variants.flatMap(v=>[v.brand||"",v.variant,v.sku||""])].join(" ").toLowerCase().includes(find.trim().toLowerCase()));
 const buyerItems=selected.flatMap(variantsOf).filter(v=>v.ready);
 const unavailable = ids.length - selected.length;
 const dirty = !!copyFrom || !!initialFamilyIds?.length || name !== initialName || ids.length !== initial.length || ids.some((id,index)=>id!==initial[index]);
 function move(id: string, to: string, restoreFocus = false) {
  const adding = to === "builder-selected";
  if (adding === selectedIds.has(id)) return;
  if (adding && selected.length >= selectedLimit) SL(selected.length + 1);
  I(adding ? [...ids,id] : ids.filter(value => value !== id));
  setMovement(`${byId.get(id)?.name} ${adding ? "added to the collection" : "removed from the collection"}.`);
  if (restoreFocus) requestAnimationFrame(() => {
    const selector = `[data-family-id="${CSS.escape(id)}"] [data-builder-membership]`;
    (formRef.current?.querySelector<HTMLElement>(selector) ??
      formRef.current?.querySelector<HTMLElement>('[aria-label="Find products"]'))?.focus({preventScroll:true});
  });
 }
 function reorder(id: string, delta: number) {
  const from = ids.indexOf(id), to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return;
  if (to >= selectedLimit) SL(to + 1);
  I(arrayMove(ids, from, to));
  setMovement(`${byId.get(id)?.name} moved to position ${to + 1} of ${ids.length}.`);
 }
 function stopDrag() {
  A("");
  setDestination("");
 }
 function end(e: DragEndEvent) {
  stopDrag();
  if (busy || !e.over) return;
  const id = String(e.active.id);
  const orderId = e.over.data.current?.orderId as string | undefined;
  if (orderId) {
    const from = ids.indexOf(id), to = ids.indexOf(orderId);
    if (to < 0 || from === to) return;
    if (from >= 0) reorder(id, to - from);
    else {
      I([...ids.slice(0,to),id,...ids.slice(to)]);
      setMovement(`${byId.get(id)?.name} inserted before ${byId.get(orderId)?.name}.`);
    }
    return;
  }
  if (e.over.id === "builder-selected" || e.over.id === "builder-library") move(id, e.over.id);
 }
 async function submit(share=false, intent: DraftIntent = "save") {
  if (busy) return;
  const n = name.trim();
  if (intent !== "remove" && (!n || !english(n))) { E("Enter a collection name in English."); return; }
  if ((!isDraft && !current || intent === "publish") && [fullCatalog,...workspace.collections].some(g => g.toLowerCase() === n.toLowerCase())) {
    E("Choose a different collection name."); return;
  }
  if (share && !buyerItems.length) { E("Verify at least one variant before sharing."); return; }
  if (intent === "publish" && unavailable) { E("Remove unavailable products or restore them before publishing."); return; }
  B(true); E("");
  try {
    if (intent === "remove" && !await confirmAction(`Delete the private collection draft "${item?.name}"?`)) return;
    if (intent === "publish" && !await confirmAction(`Publish "${n}"? Ready sizes will be available in its buyer view. You can prepare a new buyer link in Send.`)) return;
    if (isDraft) await onDraftAction(intent,n,ids);
    else await onSave(n,selected.map(f=>f.id));
    if (share && onShare) onShare(n);
    else close();
  } catch(e) { E(e instanceof Error ? e.message : "Could not save the collection."); }
  finally { B(false); }
 }
 const activeFamily=workspace.families.find(f=>f.id===active);
 return <form className="collection-builder fields" ref={formRef} noValidate onSubmit={e=>{e.preventDefault();void submit()}} data-dirty={dirty} data-working={busy}>
   <MobileSectionNav label="Collection sections" sections={[{label:"Library",target:"[data-builder-lane=builder-library]"},{label:"My collection",target:"[data-builder-lane=builder-selected]",count:selected.length},{label:"Preview",target:".builder-preview"}]} />
   <div className="builder-intro"><div><p className="smart-eyebrow">VISUAL CATALOGUE BUILDER</p><h2>Assemble your collection</h2><p>Drag products into or out of your collection, or use Add and Remove. Only verified sizes appear in buyer links.</p></div><div className="builder-counts"><span>{selected.length} products</span><span data-tone="success">{buyerItems.length} ready sizes</span></div></div>
   {!!initialFamilyIds?.length && <p>The selection adds whole products. Review their Ready sizes before preparing a buyer link.</p>}
   {isDraft && <p data-tone="pending">Private draft. Buyers can view Ready products in this collection after you publish it.</p>}
   {!!unavailable && <div className="top-actions"><p role="status">{unavailable} unavailable {unavailable === 1 ? "product" : "products"} in this draft.</p>
     <button type="button" className="secondary" disabled={busy} onClick={()=>I(ids.filter(id=>byId.has(id)))}>Remove unavailable products</button></div>}
   <label>Collection name<input required maxLength={100} readOnly={!!current} disabled={busy} value={name} data-field-state={!name.trim()?"missing":english(name)?"filled":"invalid"} placeholder="Enter collection name" onChange={e=>N(e.target.value)}/></label>
   <DndContext sensors={sensors} collisionDetection={collision} onDragStart={e=>A(String(e.active.id))}
     onDragOver={e=>{
       const ordered = e.over?.data.current?.orderId as string | undefined;
       setDestination(ordered ? `Move to the position of ${byId.get(ordered)?.name}`
         : e.over?.id === "builder-selected" ? "Drop in My collection"
           : e.over?.id === "builder-library" ? "Drop in Product library" : "");
     }}
     onDragEnd={end} onDragCancel={stopDrag}>
    <div className="builder-layout">
     <Lane id="builder-library" title="Product library" count={available.length} busy={busy}>
      <div className="builder-filter"><input aria-label="Find products" placeholder="Search product, brand, size or SKU" value={find} onChange={e=>{F(e.target.value);L(24)}}/><select aria-label="Filter builder category" value={category} onChange={e=>{C(e.target.value);L(24)}}><option value="">All categories</option>{Object.values(workspace.departments).flat().map(c=><option key={c}>{c}</option>)}</select><label className="check"><input type="checkbox" checked={readyOnly} onChange={e=>{R(e.target.checked);L(24)}}/>Ready products only</label></div>
      <div className="builder-list">{available.slice(0,limit).map(f=><ProductCard key={f.id} family={f} selected={false} departments={workspace.departments} busy={busy} move={()=>move(f.id,"builder-selected",true)}/>)}
      {!available.length&&<div className="smart-empty">No matching products. Drop selected products here to remove them.</div>}</div>
      <div className="top-actions"><button type="button" className="secondary" disabled={busy||!available.length} onClick={()=>I(old=>[...new Set([...old,...available.map(f=>f.id)])])}>Add all matches</button>{available.length>limit&&<button type="button" className="secondary" onClick={()=>L(x=>x+24)}>Show more</button>}</div>
     </Lane>
     <Lane id="builder-selected" title="My collection" count={selected.length} busy={busy}>
      <div className="builder-list">{selected.slice(0,selectedLimit).map((f,index)=><ProductCard key={f.id} family={f} selected departments={workspace.departments} busy={busy} position={index+1} earlier={index>0?()=>reorder(f.id,-1):undefined} later={index<selected.length-1?()=>reorder(f.id,1):undefined} move={()=>move(f.id,"builder-library",true)}/>)}
       {!selected.length&&<div className="smart-empty">Drop products here to build your catalogue.</div>}</div>
      {selected.length>selectedLimit&&<button type="button" className="secondary" onClick={()=>SL(x=>x+24)}>Show more</button>}
      <small className="muted" role="status">{movement || "Drag onto a product or use the arrow buttons to arrange this collection. New buyer links use the saved order."}</small>
     </Lane>
    </div>
    <DragOverlay dropAnimation={null}>{activeFamily?<div className="builder-drag-preview">{activeFamily.name}{destination && <small>{destination}</small>}</div>:null}</DragOverlay>
   </DndContext>
   <section className="builder-preview" tabIndex={-1} aria-label="Buyer preview"><header><div><h3>{isDraft ? "Preview after publishing" : "Buyer link preview"}</h3><small>Verified sizes only. Buyer links are text-only by default. To add product photos, select Include product photos in Send.</small></div><button type="button" className="secondary" aria-expanded={preview} onClick={()=>P(v=>!v)}>{preview?"Hide preview":"Show preview"}</button></header>
   {preview&&<><div className="builder-preview-items">{buyerItems.slice(0,100).map(v=><div key={v.id}><b>{v.name}</b><small>{[v.category,v.brand,v.variant,v.unit].filter(Boolean).join(" / ")}</small></div>)}</div>{!buyerItems.length&&<p>No verified sizes yet.</p>}{buyerItems.length>100&&<small>First 100 of {buyerItems.length} verified sizes shown.</small>}</>}
   </section>
   {issue&&<p role="alert">{issue}</p>}
   <footer className="builder-footer"><small>{dirty?"Unsaved changes":"No changes"}</small><button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button><button className="primary" disabled={busy}>{isDraft ? "Save private draft" : "Save collection"}</button>{draftId && item && <><button type="button" className="secondary" onClick={()=>void submit(false,"publish")} disabled={busy}>Publish collection</button><button type="button" className="secondary" data-tone="danger" onClick={()=>void submit(false,"remove")} disabled={busy}>Delete draft</button></>}{!isDraft&&onShare&&<button type="button" className="primary" disabled={busy||!buyerItems.length} onClick={()=>void submit(true)}>Save & Share</button>}</footer>
 </form>;
}

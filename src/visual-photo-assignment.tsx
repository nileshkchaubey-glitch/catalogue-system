import {useState} from "react";
import {DndContext, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, DragOverlay, pointerWithin, rectIntersection} from "@dnd-kit/core";
import type {DragEndEvent, DragStartEvent, CollisionDetection} from "@dnd-kit/core";
import type {Family,Workspace} from "./model";
import {brandKey} from "../shared/brands.mjs";
import {CategoryLabel} from "./ui";
import {GripPointerSensor} from "./grip-pointer-sensor";
import {targetId,targetLabel} from "./photo-assignments";
import type {PhotoTarget,PhotoAssignment} from "./photo-assignments";

const collision:CollisionDetection=args=>{
  const pointer=pointerWithin(args);return pointer.length?pointer:args.pointerCoordinates?[]:rectIntersection(args);
};
export function PhotoDrag({refPath,index,used,selected,busy,onPick}:{refPath:string;index:number;used:boolean;selected:boolean;busy:boolean;onPick:(on:boolean)=>void}){
  const {attributes,listeners,setNodeRef,setActivatorNodeRef,isDragging}=useDraggable({id:"photo:"+refPath,data:{photo:refPath},disabled:busy});
  return <article ref={setNodeRef} className="media-manager-item visual-media-item" data-selected={selected} data-dragging={isDragging}>
    <img loading="lazy" src={refPath} alt={"Private image "+index} draggable={false}/>
    <label data-tone={used?"success":"pending"}><input type="checkbox" checked={selected} disabled={busy} onChange={e=>onPick(e.target.checked)}/>{used?"In use":"Unassigned"}</label>
    <button type="button" className="secondary photo-drag-handle" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={"Move photo " + index} disabled={busy}>Move photo</button>
  </article>;
}
function DropTarget({family,workspace,selected,checked,busy,onCheck,stage}:{family:Family;workspace:Workspace;selected:string[];checked:boolean;busy:boolean;onCheck:(on:boolean)=>void;stage:(target:PhotoTarget,photos:string[])=>void}){
  const [scope,setScope]=useState("");
  const brands=[...new Map(family.variants.filter(v=>v.brand).map(v=>[brandKey(v.brand),v.brand!])).entries()];
  const options:PhotoTarget[]=[{familyId:family.id,scope:"family",key:""},...brands.map(([key])=>({familyId:family.id,scope:"brand" as const,key})),...family.variants.map(v=>({familyId:family.id,scope:"variant" as const,key:v.id}))];
  const target=options.find(t=>targetId(t)===scope)||options[0];
  const {setNodeRef,isOver}=useDroppable({id:"target:"+family.id,data:{target},disabled:busy});
  return <article className="photo-drop-target" ref={setNodeRef} data-over={isOver}>
    <div className="photo-target-head"><input type="checkbox" aria-label={"Select product "+family.name} checked={checked} disabled={busy} onChange={e=>onCheck(e.target.checked)}/>{family.photo?<img src={family.photo} alt="" loading="lazy"/>:<span className="photo-target-placeholder">No cover</span>}<div><b>{family.name}</b><CategoryLabel category={family.category} departments={workspace.departments}/></div></div>
    <label>Photo destination<select aria-label={"Photo destination for "+family.name} value={targetId(target)} disabled={busy} onChange={e=>setScope(e.target.value)}>{options.map(t=><option key={targetId(t)} value={targetId(t)}>{t.scope==="family"?"Shared product gallery":t.scope==="brand"?"Brand: "+targetLabel(family,t).split(" — ").slice(1).join(" — "):"Size: "+targetLabel(family,t).split(" — ").slice(1).join(" — ")}</option>)}</select></label>
    <button type="button" className="secondary" disabled={busy||!selected.length||(target.scope==="variant"&&selected.length!==1)} onClick={()=>stage(target,selected)}>Queue selected photos</button>
    <small>{isOver?"Release to queue this photo":target.scope==="variant"?"One photo; replaces this size override":"Drop a photo here or use the button"}</small>
  </article>;
}
export function PhotoTargets({workspace,picked,chosen,choose,busy,stage}:{workspace:Workspace;picked:string[];chosen:string[];choose:(ids:string[])=>void;busy:boolean;stage:(target:PhotoTarget,photos:string[])=>void}){
  const [search,S]=useState("");const [page,P]=useState(0);
  const matches=workspace.families.filter(f=>[f.name,f.category,...f.variants.flatMap(v=>[v.brand||"",v.variant])].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="visual-targets"><h3>Choose products</h3><label>Find products<input aria-label="Find photo targets" value={search} onChange={e=>{S(e.target.value);P(0)}}/></label>
    <div className="top-actions"><button type="button" className="link" disabled={busy||!matches.length} onClick={()=>choose([...new Set([...chosen,...matches.map(f=>f.id)])])}>Select all matches</button><button type="button" className="link" disabled={busy||!chosen.length} onClick={()=>choose([])}>Clear selection</button></div>
    <div className="visual-target-list">{matches.slice(page*12,(page+1)*12).map(f=><DropTarget key={f.id} family={f} workspace={workspace} selected={picked} checked={chosen.includes(f.id)} busy={busy} onCheck={on=>choose(on?[...new Set([...chosen,f.id])]:chosen.filter(id=>id!==f.id))} stage={stage}/>)}</div>
    {!matches.length&&<p>No matching products.</p>}
    <div className="top-actions"><button type="button" className="secondary" disabled={!page||busy} onClick={()=>P(p=>p-1)}>Previous products</button><button type="button" className="secondary" disabled={busy||(page+1)*12>=matches.length} onClick={()=>P(p=>p+1)}>More products</button></div>
  </section>;
}
export function PhotoDragWorkspace({children,stage,busy}:{children:React.ReactNode;stage:(target:PhotoTarget,photos:string[])=>void;busy:boolean}){
  const [active,A]=useState("");
  const sensors=useSensors(useSensor(GripPointerSensor,{distance:7}),useSensor(KeyboardSensor));
  function start(e:DragStartEvent){A(String(e.active.data.current?.photo||""))}
  function end(e:DragEndEvent){A("");const ref=e.active.data.current?.photo,target=e.over?.data.current?.target as PhotoTarget|undefined;if(!busy&&typeof ref==="string"&&target)stage(target,[ref])}
  return <DndContext sensors={sensors} collisionDetection={collision} onDragStart={start} onDragEnd={end} onDragCancel={()=>A("")}>{children}<DragOverlay dropAnimation={null}>{active?<img className="photo-drag-preview" src={active} alt="Moving photo"/>:null}</DragOverlay></DndContext>;
}
export function PhotoQueue({workspace,queue,busy,remove,clear,save}:{workspace:Workspace;queue:PhotoAssignment[];busy:boolean;remove:(target:PhotoTarget)=>void;clear:()=>void;save:()=>void}){
  return <section className="photo-queue" aria-label="Photo assignment review"><header><div><h3>Review assignments</h3><small>Nothing is assigned until you confirm.</small></div><span>{queue.length} {queue.length===1?"destination":"destinations"}</span></header>
    {queue.length===0?<p className="muted">Drag a photo or queue a selection to get started.</p>:<><div className="photo-queue-list">{queue.map(({target,photos})=>{const f=workspace.families.find(x=>x.id===target.familyId);return <article key={targetId(target)}><div><b>{f?targetLabel(f,target):"Product no longer available"}</b><small>{target.scope==="variant"?"Replace size override":"Keep existing cover; append new images"}</small><div className="photo-queue-thumbs">{photos.map(ref=><img src={ref} alt="Queued photo" key={ref}/>)}</div></div><button type="button" className="secondary" disabled={busy} aria-label={"Remove assignment for "+(f?targetLabel(f,target):target.familyId)} onClick={()=>remove(target)}>Remove</button></article>})}</div><div className="top-actions"><button type="button" className="secondary" disabled={busy} onClick={clear}>Clear queue</button><button type="button" className="primary" disabled={busy} onClick={save}>Confirm assignments ({queue.length})</button></div></>}
  </section>;
}

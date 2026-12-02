import { useMemo, useState, useEffect, useRef } from "react";
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Package, Tags, Check, Users, Plus, Send, ImagePlus, LibraryBig, Pencil, LayoutGrid } from "lucide-react";
import type { Family, Product, Workspace } from "./model";
import { variantsOf } from "./model";
import { validPrice } from "./pricing";
import { CategoryLabel, StatusLegend } from "./ui";

type Note = {id:string; text:string; pinned:boolean};
function readNotes(key:string): Note[] {
  try {
    const data:unknown=JSON.parse(localStorage.getItem(key)||"[]");
    return Array.isArray(data)?data.filter((n):n is Note=>!!n&&typeof n.id==="string"&&typeof n.text==="string"&&typeof n.pinned==="boolean").slice(0,30).map(n=>({id:n.id,text:n.text.slice(0,1000),pinned:n.pinned})): [];
  } catch {return [];}
}
function NoteCard({note,update,remove,move,index,total}:{note:Note;update:(patch:Partial<Note>)=>void;remove:()=>void;move:(delta:number)=>void;index:number;total:number}) {
  const {attributes,listeners,setNodeRef,transform,transition,isDragging}=useSortable({id:note.id});
  const style={transform:transform?`translate3d(${transform.x}px,${transform.y}px,0)`:undefined,transition,zIndex:isDragging?2:undefined};
  return <article ref={setNodeRef} className="smart-note" data-pinned={note.pinned} data-dragging={isDragging} style={style}>
    <div className="smart-note-head"><button type="button" className="note-grip" {...attributes} {...listeners} aria-label={"Drag note "+(index+1)}><span aria-hidden="true">::</span> Move</button><button type="button" className="note-pin" aria-pressed={note.pinned} onClick={()=>update({pinned:!note.pinned})}>{note.pinned?"Unpin":"Pin"}</button></div>
    <textarea aria-label={"Private note "+(index+1)} rows={4} maxLength={1000} placeholder="Write a catalogue task..." value={note.text} onChange={e=>update({text:e.target.value})}/>
    <div className="smart-note-foot"><button type="button" disabled={index===0} onClick={()=>move(-1)} aria-label={"Move note "+(index+1)+" earlier"}>Earlier</button><button type="button" disabled={index===total-1} onClick={()=>move(1)} aria-label={"Move note "+(index+1)+" later"}>Later</button><button type="button" className="note-delete" onClick={remove}>Delete</button></div>
  </article>;
}
function PrivateNotes({ownerId}:{ownerId:string}) {
  const key="xl.catalogue.notes.v1."+ownerId;
  const [notes,setNotes]=useState(()=>readNotes(key));
  const [storageError,setStorageError]=useState(false);
  const [removeId,setRemoveId]=useState("");
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}));
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(notes));setStorageError(false)}catch{setStorageError(true)}},[key,notes]);
  function move(id:string,delta:number){setNotes(list=>{const i=list.findIndex(n=>n.id===id);return i<0||i+delta<0||i+delta>=list.length?list:arrayMove(list,i,i+delta)})}
  function end({active,over}:DragEndEvent){if(!over||active.id===over.id)return;setNotes(list=>{const from=list.findIndex(n=>n.id===active.id),to=list.findIndex(n=>n.id===over.id);return from<0||to<0?list:arrayMove(list,from,to)})}
  function update(id:string,patch:Partial<Note>){setNotes(list=>{const next=list.map(n=>n.id===id?{...n,...patch}:n);if(patch.pinned===true){const i=next.findIndex(n=>n.id===id);return arrayMove(next,i,0)}return next})}
  return <section className="smart-panel smart-notes"><header><div><h2>Private notes</h2><p>Drag to arrange. Pin important tasks at the front.</p></div><button type="button" className="secondary" disabled={notes.length>=30} onClick={()=>setNotes(list=>[{id:crypto.randomUUID(),text:"",pinned:false},...list])}><Plus size={15}/> Add note</button></header>
    <p className="smart-local-note">Stored on this browser only. Not synced or shared with buyers. Avoid confidential details on shared devices.</p>
    {storageError&&<p role="alert">Local storage is unavailable. Notes will be lost when this page closes.</p>}
    {removeId&&<div className="smart-confirm" role="group" aria-label="Delete note confirmation"><span>Delete this note?</span><button type="button" className="secondary" onClick={()=>setRemoveId("")}>Cancel</button><button type="button" className="secondary" data-tone="danger" onClick={()=>{setNotes(list=>list.filter(n=>n.id!==removeId));setRemoveId("")}}>Delete note</button></div>}
    {!notes.length?<div className="smart-empty">No notes yet. Add a reminder for your next catalogue task.</div>:<DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}><SortableContext items={notes.map(n=>n.id)} strategy={rectSortingStrategy}><div className="smart-note-grid">{notes.map((note,index)=><NoteCard key={note.id} note={note} index={index} total={notes.length} update={patch=>update(note.id,patch)} remove={()=>setRemoveId(note.id)} move={delta=>move(note.id,delta)}/>)}</div></SortableContext></DndContext>}
  </section>;
}

type Queue = "all"|"photos"|"rates"|"review"|"ready";
export function SmartDashboard({workspace,ownerId,loaded,records,issue,refresh,newProduct,importProducts,aiImport,photos,review,rates,edit,board,products,collections,customers,share,builder}:{workspace:Workspace;ownerId:string;loaded:boolean;records:boolean;issue:string;refresh:()=>void;newProduct:()=>void;importProducts:()=>void;aiImport:()=>void;photos:()=>void;review:()=>void;rates:(ids:string[])=>void;edit:(family:Family)=>void;board:()=>void;products:()=>void;collections:()=>void;customers:()=>void;share:()=>void;builder:()=>void}) {
  const [queue,Q]=useState<Queue>("all");
  const [search,S]=useState("");
  const [limit,L]=useState(8);
  const queueRef=useRef<HTMLElement>(null);
  function showQueue(next:Queue){Q(next);S("");L(8);queueRef.current?.scrollIntoView({block:"start",behavior:"instant"})}
  const variants=useMemo(()=>workspace.families.flatMap(variantsOf),[workspace.families]);
  const photoMissing=variants.filter(v=>!v.photo),rateMissing=variants.filter(v=>!v.rate||!validPrice(v.rate));
  const unverified=variants.filter(v=>!v.ready);
  const ready=variants.filter(v=>v.ready&&!!v.photo);
  const percent=variants.length?Math.round(ready.length/variants.length*100):0;
  const familyById=new Map(workspace.families.map(f=>[f.id,f]));
  function status(v:Product){return [!v.photo?"Photo missing":"",!v.rate||!validPrice(v.rate)?"Rate pending":"",!v.ready?"Review size":""].filter(Boolean)}
  const candidates=variants.filter(v=>(queue==="photos"?!v.photo:queue==="rates"?!v.rate||!validPrice(v.rate):queue==="review"?!v.ready:queue==="ready"?v.ready&&!!v.photo:status(v).length>0)&&[v.name,v.brand,v.variant,v.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const stats=[
    {label:"Products",value:workspace.families.length,detail:variants.length+(variants.length===1?" variant":" variants"),Icon:Package,tone:"action",run:products},
    {label:"Ready variants",value:ready.length,detail:"Verified with photo",Icon:Check,tone:"success",run:()=>showQueue("ready")},
    {label:"Missing photos",value:photoMissing.length,detail:"Variants needing images",Icon:ImagePlus,tone:photoMissing.length?"missing":"success",run:()=>showQueue("photos")},
    {label:"Pending rates",value:rateMissing.length,detail:"Variants needing rates",Icon:Tags,tone:rateMissing.length?"missing":"success",run:()=>showQueue("rates")},
    {label:"Collections",value:workspace.collections.length,detail:"Catalogue groups",Icon:LibraryBig,tone:"action",run:collections},
    {label:"Customers",value:workspace.customers.length,detail:"Saved contacts",Icon:Users,tone:"action",run:customers}
  ];
  return <main className="workspace-page smart-dashboard">
    <header className="smart-dashboard-heading"><div><p className="smart-eyebrow">CATALOGUE PRODUCTION</p><h1>Dashboard</h1><p>Everything you need to prepare, review and share your catalogue.</p></div><button type="button" className="primary" disabled={!loaded} onClick={newProduct}><Plus size={18}/> Start entry</button></header>
    <StatusLegend/>
    {issue&&<p role="alert">{issue} <button type="button" className="secondary" onClick={refresh}>Refresh</button></p>}
    {!loaded?<p role="status">Loading workspace...</p>:<>
      <div className="smart-stat-grid">{stats.map(({label,value,detail,Icon,tone,run})=><button type="button" className="smart-stat" data-tone={tone} onClick={run} key={label}><span className="smart-stat-icon"><Icon size={19}/></span><span className="smart-stat-label">{label}</span><strong>{value.toLocaleString("en-IN")}</strong><small>{detail}</small></button>)}</div>
      <div className="smart-dashboard-mid"><section className="smart-panel smart-readiness"><div><p className="smart-eyebrow">BUYER READINESS</p><h2>{percent}% ready</h2><p>{ready.length} of {variants.length} variants verified with photos</p></div><div className="smart-progress" role="progressbar" aria-label="Catalogue readiness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+"%"}}/></div><div className="smart-progress-foot"><span>{unverified.length} awaiting review</span><button type="button" className="secondary" disabled={!variants.length} onClick={review}>Review catalogue</button></div><small>Rate completeness is tracked separately. Missing counts may overlap.</small></section>
      <section className="smart-panel smart-quick"><header><div><p className="smart-eyebrow">CREATE & SHARE</p><h2>Quick actions</h2></div></header><div className="smart-action-grid"><button type="button" className="secondary" onClick={board}>Visual product board</button><button type="button" className="secondary" onClick={builder}>Catalogue builder</button><button type="button" className="secondary" onClick={importProducts}>Import products</button><button type="button" className="secondary ai-entry-action" onClick={aiImport}>AI-assisted import</button><button type="button" className="secondary" disabled={!records} onClick={photos}>Add photos</button><button type="button" className="secondary" disabled={!rateMissing.length} onClick={()=>rates(rateMissing.map(v=>v.id))}>Fill missing rates</button><button type="button" className="primary" disabled={!records||!ready.length} onClick={share}><Send size={16}/> Share catalogue</button></div></section></div>
      <section ref={queueRef} className="smart-panel smart-queue"><header><div><p className="smart-eyebrow">WORK QUEUE</p><h2>{queue==="ready"?"Ready variants":"What needs attention?"}</h2><p>{queue==="ready"?"Verified variants with a photo.":"Open a product to complete its actual details."}</p></div><span className="smart-queue-count">{candidates.length} variants</span></header><div className="smart-queue-toolbar"><div className="smart-filter" role="group" aria-label="Work queue filters">{([["all","All pending"],["photos","Photos"],["rates","Rates"],["review","Review"],["ready","Ready"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={queue===id} onClick={()=>{Q(id);L(8)}}>{label}</button>)}</div><input aria-label="Search pending products" value={search} placeholder="Search pending products" onChange={e=>{S(e.target.value);L(8)}}/></div>
      {candidates.length?<div className="smart-queue-list">{candidates.slice(0,limit).map(v=><article className="smart-queue-item" key={v.id}>{v.photo?<img src={v.photo} alt="" loading="lazy"/>:<div className="smart-missing-photo"><ImagePlus size={22}/></div>}<div className="smart-item-info"><strong>{v.name}</strong><small>{[v.brand,v.variant,v.unit].filter(Boolean).join(" / ")}</small><CategoryLabel category={v.category} departments={workspace.departments}/><div className="smart-item-states">{queue==="ready"&&<span data-tone="success">Ready</span>}{status(v).map(label=><span key={label} data-tone={label==="Review size"?"pending":"missing"}>{label}</span>)}</div></div><button type="button" className="secondary edit-action" onClick={()=>{const family=familyById.get(v.familyId);if(family)edit(family)}}><Pencil size={14}/> Edit</button></article>)}</div>:<div className="smart-empty">{search?"No matching products.":queue==="ready"?"No ready variants yet.":variants.length?"No pending variants in this view.":"Add or import your first product to get started."}</div>}
      {candidates.length>limit&&<button type="button" className="secondary" onClick={()=>L(n=>n+12)}>Show more</button>}</section>
    </>}
    <PrivateNotes key={ownerId} ownerId={ownerId}/>
  </main>;
}

import { EntryPhotoPickers } from "./features/product-entry/EntryPhotoPickers";
import { useMemo, useState, useRef, useId } from "react";
import { DndContext, KeyboardSensor, useSensor, useSensors, closestCenter } from "@dnd-kit/core";
import type { CollisionDetection, DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Package, Tags, Check, Users, Plus, Send, ImagePlus, LibraryBig, Pencil, LayoutGrid, FileSpreadsheet, Sparkles, ClipboardCheck, ListChecks } from "lucide-react";
import { ProductMenu } from "./features/catalogue-browser/ProductActions";
import type { ProductActions } from "./features/catalogue-browser/ProductActions";
import type { Family, Product, Workspace } from "./model";
import { variantsOf } from "./model";
import { needsRate } from "./features/catalogue-browser/view.mjs";
import { CategoryLabel, MoreMenu, StatusLegend } from "./ui";
import { GripPointerSensor } from "./grip-pointer-sensor";
import { ReadinessProgress } from "./readiness-progress";
import { confirmAction } from "./confirm";

import type { PrivateNoteSync } from "./use-private-notes";
import { maxNoteLength, maxNotes, noteTasks, validNoteTask } from "../shared/private-notes.mjs";
import type { Note, NoteTask } from "../shared/private-notes.mjs";
import { needsReadyReview } from "../shared/ready-gate.mjs";

type NoteActions = Partial<Record<NoteTask, () => void>>;
type NoteDock = "top" | "bottom";
function readDock(key:string):NoteDock {
  try { return localStorage.getItem(key)==="top"?"top":"bottom"; }
  catch { return "bottom"; }
}

function storePosition(key: string, position: NoteDock) {
  try { localStorage.setItem(key, position); }
  catch { /* Keep the setting for the current session. */ }
}

function reorderNotes(notes: Note[], from: number, to: number) {
  return from !== to && notes[from] && notes[to]?.pinned === notes[from].pinned
    ? arrayMove(notes, from, to) : notes;
}

const closestNoteCenter: CollisionDetection = args => closestCenter({
  ...args,
  droppableContainers: args.droppableContainers.filter(container =>
    container.data.current?.pinned === args.active.data.current?.pinned),
});

function NoteCard({ note, position, canMoveEarlier, canMoveLater, edit, togglePin, remove, duplicate, move, actions, setTask }: {
  note: Note;
  position: number;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  edit: (text: string) => void;
  togglePin: () => void;
  remove: () => void;
  duplicate?: () => void;
  move: (delta: number) => void;
  actions: NoteActions;
  setTask: (task?:NoteTask)=>void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: note.id, data: { pinned: note.pinned },
  });
  const style = {
    transform: transform ? `translate3d(${transform.x}px,${transform.y}px,0)` : undefined,
    transition,
    zIndex: isDragging ? 2 : undefined,
  };
  return <article ref={setNodeRef} className="smart-note" data-pinned={note.pinned} data-dragging={isDragging} style={style}>
    <div className="smart-note-head">
      <button ref={setActivatorNodeRef} type="button" className="note-grip" {...attributes} {...listeners} aria-label={`Drag note ${position}`}>
        <span aria-hidden="true">::</span> Drag
      </button>
      <button type="button" className="note-pin" aria-label={`Pin note ${position}`} aria-pressed={note.pinned} onClick={togglePin}>
        Pin {note.pinned && <Check size={14} aria-hidden="true"/>}
      </button>
    </div>
    <textarea aria-label={`Private note ${position}`} rows={4} maxLength={maxNoteLength} placeholder="Write a catalogue task..." value={note.text} onChange={event => edit(event.target.value)}/>
    <div className="smart-note-task">
      <label><span>Linked task</span><select aria-label={`Linked task for note ${position}`} value={note.task??""} onChange={e=>setTask(validNoteTask(e.target.value)?e.target.value:undefined)}>
        <option value="">No linked task</option>
        {noteTasks.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      {note.task&&<button type="button" aria-label={`Open linked task for note ${position}`} disabled={!actions[note.task]} onClick={()=>note.task&&actions[note.task]?.()}>Open task</button>}
      {note.task&&!actions[note.task]&&<small role="status">Task currently unavailable.</small>}
    </div>
    <div className="smart-note-foot">
      <button type="button" disabled={!canMoveEarlier} onClick={() => move(-1)} aria-label={`Move note ${position} earlier`}>Earlier</button>
      <button type="button" disabled={!canMoveLater} onClick={() => move(1)} aria-label={`Move note ${position} later`}>Later</button>
      <MoreMenu name={`Actions for note ${position}`} compact actions={[
        { label: "Duplicate note", disabled: !duplicate, run: () => duplicate?.() },
        { label: "Delete note", danger: true, run: remove },
      ]} />
    </div>
  </article>;
}

function PrivateNotes({ sync, dock, toggleDock, actions }: {
  sync: PrivateNoteSync;
  dock: NoteDock;
  toggleDock: () => void;
  actions: NoteActions;
}) {
  const contentId = useId();
  const { mode, notes, changeNotes: setNotes } = sync;
  const [expanded, setExpanded] = useState(true);
  const sensors = useSensors(useSensor(GripPointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const isSynced = mode === "synced";
  const canEdit = !isSynced || !!sync.remote && sync.busy !== "write" && !sync.conflict;

  function addNote(source?: Note) {
    const note = { id: crypto.randomUUID(), text: source?.text ?? "", task: source?.task, pinned: false };
    setNotes(list => {
      if (list.length >= maxNotes) return list;
      const index = list.filter(item => item.pinned).length;
      return [...list.slice(0, index), note, ...list.slice(index)];
    });
    setExpanded(true);
  }

  function togglePin(note: Note) {
    setNotes(list => {
      const others = list.filter(item => item.id !== note.id);
      const index = note.pinned ? others.filter(item => item.pinned).length : 0;
      return [...others.slice(0, index), { ...note, pinned: !note.pinned }, ...others.slice(index)];
    });
  }

  function move(id: string, delta: number) {
    setNotes(list => {
      const from = list.findIndex(note => note.id === id);
      return reorderNotes(list, from, from + delta);
    });
  }

  function end({ active, over }: DragEndEvent) {
    if (!over) return;
    setNotes(list => reorderNotes(list, list.findIndex(note => note.id === active.id), list.findIndex(note => note.id === over.id)));
  }

  return <section className="smart-panel smart-notes" data-dock={dock}>
    <header>
      <div><h2>Private notes</h2><p>Pinned notes stay at the front. Drag or use Earlier and Later to arrange notes.</p></div>
      <div className="smart-notes-actions">
        <button type="button" className="secondary" onClick={toggleDock}>{dock==="top"?"Dock below queue":"Dock above queue"}</button>
        <button type="button" className="secondary" aria-expanded={expanded} aria-controls={contentId} onClick={() => setExpanded(value => !value)}>
          {expanded ? "Collapse notes" : "Expand notes"}
        </button>
        <button type="button" className="secondary" disabled={!canEdit || notes.length >= maxNotes} onClick={() => addNote()}><Plus size={15}/> Add note</button>
      </div>
    </header>
    {!isSynced && sync.storageError && <p role="alert">Local storage is unavailable. Device notes are available until this workspace closes.</p>}
    <div id={contentId} className="smart-notes-content" hidden={!expanded}>
      {expanded && <>
        <div className="smart-notes-actions" role="group" aria-label="Private note location">
          <button type="button" className="secondary" aria-pressed={!isSynced} onClick={() => sync.switchMode("device")}>This browser</button>
          <button type="button" className="secondary" aria-pressed={isSynced} onClick={() => sync.switchMode("synced")}>Synced notes</button>
        </div>
        {!isSynced ? <p className="smart-local-note">Device notes stay in this browser. To copy them to your owner account, open Synced notes.</p> : <>
          <p className="smart-local-note">Synced notes are private to your owner account. Save changes to open them on another device.</p>
          {sync.issue && <p role="alert">{sync.issue}</p>}
          {sync.conflict && <section className="smart-confirm" aria-label="Notes sync conflict">
            <p role="alert">Notes changed on another device. Review the saved version and choose which version to keep.</p>
            <details>
              <summary>Review latest synced notes ({sync.conflict.notes.length})</summary>
              {sync.conflict.notes.length ? <ul>{sync.conflict.notes.map(note => <li key={note.id}>{note.text || "Empty note"}</li>)}</ul> : <p>No synced notes.</p>}
            </details>
            <button type="button" className="secondary" disabled={sync.busy === "write"} onClick={async () => {
              if (await confirmAction("Discard this device’s unsaved synced edits and load the latest synced notes?")) sync.useSyncedVersion();
            }}>Load synced version</button>
            <button type="button" className="secondary" disabled={sync.busy === "write"} onClick={async () => {
              if (await confirmAction("Replace the latest synced notes with the version shown on this device?")) await sync.save(true);
            }}>Save my version</button>
          </section>}
          {!sync.conflict && <div className="smart-notes-actions">
            {sync.remote && sync.hasDeviceNotes && <button type="button" className="secondary" disabled={!!sync.busy}
              onClick={() => sync.copyDeviceNotes()}>Copy device notes</button>}
            {sync.remote && <button type="button" className="secondary" disabled={!sync.dirty || !!sync.busy}
              onClick={() => void sync.save()}>Save synced notes</button>}
            {!sync.dirty && <button type="button" className="secondary" disabled={!!sync.busy}
              onClick={() => void sync.refresh()}>{sync.issue ? "Retry loading notes" : "Refresh notes"}</button>}
          </div>}
          <p role="status">{sync.busy === "write" ? "Saving synced notes…" : sync.status || (sync.dirty ? "Unsaved synced changes" : sync.busy === "read" && !sync.remote ? "Loading synced notes…" : "")}</p>
        </>}
        {(!isSynced || sync.remote) && (!notes.length ? <div className="smart-empty">No notes yet. Add a reminder for your next catalogue task.</div> :
          <fieldset className="private-note-editor" disabled={!canEdit}>
          <DndContext sensors={sensors} collisionDetection={closestNoteCenter} onDragEnd={end}>
            <SortableContext items={notes.map(note => note.id)} strategy={rectSortingStrategy}>
              <div className="smart-note-grid">{notes.map((note, index) => <NoteCard key={note.id} note={note} position={index + 1}
                canMoveEarlier={notes[index - 1]?.pinned === note.pinned}
                canMoveLater={notes[index + 1]?.pinned === note.pinned}
                edit={text => setNotes(list => list.map(item => item.id === note.id ? { ...item, text } : item))}
                actions={actions} setTask={task=>setNotes(list=>list.map(item=>item.id===note.id?{...item,task}:item))}
                togglePin={() => togglePin(note)} remove={async () => {
                  if (await confirmAction(isSynced ? "Remove this note? Save synced notes to apply the deletion across devices." : "Delete this private note from this browser?"))
                    setNotes(list => list.filter(item => item.id !== note.id));
                }} duplicate={notes.length < maxNotes ? () => addNote(note) : undefined} move={delta => move(note.id, delta)}/>)}</div>
            </SortableContext>
          </DndContext></fieldset>)}
      </>}
    </div>
  </section>;
}

type Queue = "all"|"photos"|"rates"|"review"|"needs-review"|"ready";
export function SmartDashboard({recent,workspace,ownerId,noteSync,loaded,records,issue,refresh,newProduct,photoEntry,importProducts,aiImport,evidence,photos,review,rates,edit,productActions,board,products,collections,customers,share,builder,complete}:{recent?:React.ReactNode;workspace:Workspace;ownerId:string;noteSync:PrivateNoteSync;loaded:boolean;records:boolean;issue:string;refresh:()=>void;newProduct:()=>void;photoEntry:(files:File[])=>void;importProducts:()=>void;aiImport:()=>void;evidence:()=>void;photos:()=>void;review:()=>void;rates:(ids:string[])=>void;edit:(family:Family,variantId?:string)=>void;productActions:ProductActions;board:()=>void;products:()=>void;collections:()=>void;customers:()=>void;share:()=>void;builder:()=>void;complete?:(familyIds:string[])=>void}) {
  const [queue,Q]=useState<Queue>("all");
  const [search,S]=useState("");
  const [limit,L]=useState(8);
  const queueRef=useRef<HTMLElement>(null);
  const dockKey="xl.catalogue.notes.dock.v1."+ownerId;
  const [dock,setDock]=useState<NoteDock>(()=>readDock(dockKey));
  const layoutKey = "xl.catalogue.dashboard.layout.v1." + ownerId;
  const [actionsFirst, setActionsFirst] = useState(() => readDock(layoutKey) === "top");
  const columnsKey = "xl.catalogue.dashboard.columns.v1." + ownerId;
  const [stackPanels, setStackPanels] = useState(() => readDock(columnsKey) === "top");
  const readinessKey = "xl.catalogue.dashboard.readiness.v1." + ownerId;
  const quickKey = "xl.catalogue.dashboard.quick.v1." + ownerId;
  const [minimizeReadiness, setMinimizeReadiness] = useState(() => readDock(readinessKey) === "top");
  const [minimizeQuick, setMinimizeQuick] = useState(() => readDock(quickKey) === "top");
  function updateMinimization(panel: "readiness" | "quick", minimized: boolean) {
    if (panel === "readiness") setMinimizeReadiness(minimized);
    else setMinimizeQuick(minimized);
    storePosition(panel === "readiness" ? readinessKey : quickKey, minimized ? "top" : "bottom");
  }
  function updatePanelColumns(stack: boolean) {
    setStackPanels(stack);
    storePosition(columnsKey, stack ? "top" : "bottom");
  }
  function updateDock(next: NoteDock) {
    setDock(next);
    storePosition(dockKey, next);
  }
  function updatePanelOrder(first: boolean) {
    setActionsFirst(first);
    storePosition(layoutKey, first ? "top" : "bottom");
  }
  function toggleDock() {
    updateDock(dock === "top" ? "bottom" : "top");
  }
  function focusQueue() {
    queueRef.current?.querySelector("h2")?.focus({preventScroll:true});
    queueRef.current?.scrollIntoView({block:"start",behavior:"instant"});
  }
  function showQueue(next:Queue){Q(next);S("");L(8);focusQueue()}
  const variants=useMemo(()=>workspace.families.flatMap(variantsOf),[workspace.families]);
  const photoMissing=variants.filter(v=>!v.photo),rateMissing=variants.filter(needsRate);
  const unverified=variants.filter(v=>!v.ready);
  const ready=variants.filter(v=>v.ready&&!!v.photo);
  const percent=variants.length?Math.round(ready.length/variants.length*100):0;
  const familyById=useMemo(() => new Map(workspace.families.map(f=>[f.id,f])), [workspace.families]);
  function status(v:Product){return [!v.photo?"Photo missing":"",needsRate(v)?"Rate pending":"",!v.ready?"Review size":"",readyReview.has(v.id)?"Needs review":""].filter(Boolean)}
  const readyReview=new Set(workspace.families.flatMap(f=>f.variants.filter(v=>needsReadyReview(f,v)).map(v=>v.id)));
  const pendingFamilies=[...new Set(variants.filter(v=>status(v).length>0).map(v=>v.familyId))];
  const candidates=variants.filter(v=>(queue==="photos"?!v.photo:queue==="rates"?needsRate(v):queue==="review"?!v.ready:queue==="needs-review"?readyReview.has(v.id):queue==="ready"?v.ready&&!!v.photo:status(v).length>0)&&[v.name,v.brand,v.variant,v.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const noteActions:NoteActions=loaded?{
    entry:newProduct,board,review,builder,customers,
    ...(records?{photos}:{}),
    ...(rateMissing.length?{rates:()=>rates(rateMissing.map(v=>v.id))}:{}),
    ...(records&&ready.length?{share}:{}),
  }:{};
  const stats=[
    {label:"Products",value:workspace.families.length,detail:variants.length+(variants.length===1?" variant":" variants"),Icon:Package,tone:"action",run:products},
    {label:"Ready variants",value:ready.length,detail:"Verified with photo",Icon:Check,tone:"success",run:()=>showQueue("ready")},
    {label:"Missing photos",value:photoMissing.length,detail:"Variants needing images",Icon:ImagePlus,tone:photoMissing.length?"missing":"success",run:()=>showQueue("photos")},
    {label:"Pending rates",value:rateMissing.length,detail:"Variants needing rates",Icon:Tags,tone:rateMissing.length?"missing":"success",run:()=>showQueue("rates")},
    {label:"Collections",value:workspace.collections.length,detail:"Catalogue groups",Icon:LibraryBig,tone:"action",run:collections},
    {label:"Customers",value:workspace.customers.length,detail:"Saved contacts",Icon:Users,tone:"action",run:customers}
  ];
  const readiness = <section key="readiness" className="smart-panel smart-readiness"><div><p className="smart-eyebrow">BUYER READINESS</p><h2>{percent}% ready</h2><p>{ready.length} of {variants.length} {variants.length === 1 ? "variant" : "variants"} verified with photos</p></div>{!minimizeReadiness && <><ReadinessProgress percent={percent}/><div className="smart-progress-foot"><span>{unverified.length} awaiting review</span><button type="button" className="secondary" disabled={!variants.length} onClick={review}>Review catalogue</button></div><small>Rate completeness is tracked separately. Missing counts may overlap.</small></>}</section>;
  const quickActions = <section key="quick" className="smart-panel smart-quick"><header><div><p className="smart-eyebrow">CREATE & SHARE</p><h2>Quick actions</h2></div></header>{!minimizeQuick && <div className="smart-action-grid"><button type="button" className="secondary" onClick={board}><LayoutGrid size={16} aria-hidden="true"/>Visual product board</button><button type="button" className="secondary" onClick={builder}><LibraryBig size={16} aria-hidden="true"/>Catalogue builder</button><button type="button" className="secondary" onClick={importProducts}><FileSpreadsheet size={16} aria-hidden="true"/>Import products</button><button type="button" className="secondary ai-entry-action" onClick={aiImport}><Sparkles size={16} aria-hidden="true"/>AI-assisted import</button><button type="button" className="secondary ai-entry-action" disabled={!records} onClick={evidence}><ClipboardCheck size={16} aria-hidden="true"/>Source evidence review</button><button type="button" className="secondary" disabled={!records} onClick={photos}><ImagePlus size={16} aria-hidden="true"/>Add photos</button><button type="button" className="secondary" disabled={!rateMissing.length} onClick={()=>rates(rateMissing.map(v=>v.id))}><Tags size={16} aria-hidden="true"/>Fill missing rates</button><button type="button" className="primary" disabled={!records||!ready.length} onClick={share}><Send size={16}/> Share catalogue</button></div>}</section>;
  return <main className="workspace-page smart-dashboard" id="workspace-content" tabIndex={-1}>
    <header className="smart-dashboard-heading">
      <div><h1>Dashboard</h1><p>Prepare, review and share your catalogue.</p></div>
      {recent}
      <div className="smart-dashboard-actions">
      <button type="button" className="primary" disabled={!loaded} onClick={newProduct}><Plus size={18}/> Start entry</button>
      {loaded && <button type="button" className="secondary" onClick={focusQueue}><ListChecks size={16} aria-hidden="true"/> Work queue</button>}
      {loaded && <MoreMenu name="Dashboard layout" actions={[
        { label: "Resume photo entry", run: () => photoEntry([]) },
        { label: actionsFirst ? "Show readiness first" : "Show quick actions first", run: () => updatePanelOrder(!actionsFirst) },
        { label: stackPanels ? "Show panels side by side" : "Stack panels", run: () => updatePanelColumns(!stackPanels) },
        { label: minimizeReadiness ? "Expand readiness" : "Minimize readiness", run: () => updateMinimization("readiness", !minimizeReadiness) },
        { label: minimizeQuick ? "Expand quick actions" : "Minimize quick actions", run: () => updateMinimization("quick", !minimizeQuick) },
        { label: "Reset dashboard layout",
          disabled: !actionsFirst && !stackPanels && !minimizeReadiness && !minimizeQuick && dock === "bottom", run: () => {
          updatePanelOrder(false);
          updatePanelColumns(false);
          updateMinimization("quick", false);
          updateMinimization("readiness", false);
          updateDock("bottom");
        } },
      ]} />}
      {loaded && <EntryPhotoPickers clipboard onFiles={photoEntry}/>}
      {loaded && complete && pendingFamilies.length>0 && <button type="button" className="secondary dashboard-complete" onClick={()=>complete(pendingFamilies)}><Pencil size={16} aria-hidden="true"/> Complete products ({pendingFamilies.length})</button>}
    </div></header>
    {issue&&<p role="alert">{issue} <button type="button" className="secondary" onClick={refresh}>Refresh</button></p>}
    {!loaded?<p role="status">Loading workspace...</p>:<>
      <div className="smart-stat-grid">{stats.map(({label,value,detail,Icon,tone,run})=><button type="button" className="smart-stat" data-tone={tone} onClick={run} key={label}><span className="smart-stat-icon"><Icon size={19}/></span><span className="smart-stat-label">{label}</span><strong>{value.toLocaleString("en-IN")}</strong><small>{detail}</small></button>)}</div>
      <StatusLegend/>
      <div className="smart-dashboard-mid" data-stack={stackPanels} data-actions-first={actionsFirst}>{actionsFirst ? [quickActions, readiness] : [readiness, quickActions]}</div>
      {dock==="top"&&<PrivateNotes key={ownerId} sync={noteSync} dock={dock} toggleDock={toggleDock} actions={noteActions}/>}
      <section ref={queueRef} className="smart-panel smart-queue"><header><div><p className="smart-eyebrow">WORK QUEUE</p><h2 tabIndex={-1}>{queue==="ready"?"Ready variants":"What needs attention?"}</h2><p>{queue==="ready"?"Verified variants with a photo.":"Open a product to complete its actual details."}</p></div><span className="smart-queue-count">{candidates.length} {candidates.length === 1 ? "variant" : "variants"}</span>{complete&&queue!=="ready"&&candidates.length>0&&<button type="button" className="primary" onClick={()=>complete([...new Set(candidates.map(v=>v.familyId))])}><Pencil size={14}/> Complete one by one</button>}</header><div className="smart-queue-toolbar"><div className="smart-filter" role="group" aria-label="Work queue filters">{([["all","All pending"],["photos","Photos"],["rates","Rates"],["review","Review"],...(readyReview.size?[["needs-review","Needs review ("+readyReview.size+")"] as const]:[]),["ready","Ready"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={queue===id} onClick={()=>{Q(id);L(8)}}>{label}</button>)}</div><input aria-label="Search pending products" value={search} placeholder="Search pending products" onChange={e=>{S(e.target.value);L(8)}}/></div>
      {candidates.length?<div className="smart-queue-list">{candidates.slice(0,limit).map(v=><article className="smart-queue-item" key={v.id}>{v.photo?<img src={v.photo} alt="" loading="lazy"/>:<div className="smart-missing-photo"><ImagePlus size={22}/></div>}<div className="smart-item-info"><strong>{v.name}</strong><small>{[v.brand,v.variant,v.unit].filter(Boolean).join(" / ")}</small><CategoryLabel category={v.category} departments={workspace.departments}/><div className="smart-item-states">{queue==="ready"&&<span data-tone="success">Ready</span>}{status(v).map(label=><span key={label} data-tone={label==="Review size"?"pending":"missing"}>{label}</span>)}</div></div><button type="button" className="secondary edit-action" onClick={()=>{const family=familyById.get(v.familyId);if(family)edit(family,v.id)}}><Pencil size={14}/> Edit</button><ProductMenu {...productActions} family={familyById.get(v.familyId)!} rates={()=>rates([v.id])}/></article>)}</div>:<div className="smart-empty">{search?"No matching products.":queue==="ready"?"No ready variants yet.":variants.length?"No pending variants in this view.":"Add or import your first product to get started."}</div>}
      {candidates.length>limit&&<button type="button" className="secondary" onClick={()=>L(n=>n+12)}>Show more</button>}</section>
    </>}
    {(dock==="bottom"||!loaded)&&<PrivateNotes key={ownerId} sync={noteSync} dock={dock} toggleDock={toggleDock} actions={noteActions}/>}
  </main>;
}

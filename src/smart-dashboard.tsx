import { useMemo, useState, useEffect, useRef, useId } from "react";
import { DndContext, KeyboardSensor, useSensor, useSensors, closestCenter } from "@dnd-kit/core";
import type { CollisionDetection, DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Package, Tags, Check, Users, Plus, Send, ImagePlus, LibraryBig, Pencil, LayoutGrid } from "lucide-react";
import { ProductMenu } from "./features/catalogue-browser/ProductActions";
import type { ProductActions } from "./features/catalogue-browser/ProductActions";
import type { Family, Product, Workspace } from "./model";
import { variantsOf } from "./model";
import { validPrice } from "./pricing";
import { CategoryLabel, MoreMenu, StatusLegend } from "./ui";
import { GripPointerSensor } from "./grip-pointer-sensor";
import { ReadinessProgress } from "./readiness-progress";
import { confirmAction } from "./confirm";

const noteTasks = [
  ["entry","Product entry"],["board","Product board"],["photos","Image manager"],
  ["review","Catalogue health"],["rates","Pending rates"],["builder","Catalogue builder"],
  ["customers","Customers"],["share","Send catalogue"],
] as const;
type NoteTask = typeof noteTasks[number][0];
type Note = { id: string; text: string; pinned: boolean; task?: NoteTask };
type NoteActions = Partial<Record<NoteTask,()=>void>>;
type NoteDock = "top" | "bottom";
function validNoteTask(value:unknown): value is NoteTask { return noteTasks.some(([id])=>id===value); }
function readDock(key:string):NoteDock {
  try { return localStorage.getItem(key)==="top"?"top":"bottom"; }
  catch { return "bottom"; }
}

function storePosition(key: string, position: NoteDock) {
  try { localStorage.setItem(key, position); }
  catch { /* Keep the setting for the current session. */ }
}

function readNotes(key: string): Note[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(data)) return [];
    return data
      .filter((note): note is Note => !!note && typeof note.id === "string" && typeof note.text === "string" && typeof note.pinned === "boolean")
      .slice(0, 30)
      .map(({ id, text, pinned, task }) => ({ id, text: text.slice(0, 1000), pinned, ...(validNoteTask(task)?{task}:{}) }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  } catch {
    return [];
  }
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
        <span aria-hidden="true">::</span> Move
      </button>
      <button type="button" className="note-pin" aria-label={`Pin note ${position}`} aria-pressed={note.pinned} onClick={togglePin}>
        Pin {note.pinned && <Check size={14} aria-hidden="true"/>}
      </button>
    </div>
    <textarea aria-label={`Private note ${position}`} rows={4} maxLength={1000} placeholder="Write a catalogue task..." value={note.text} onChange={event => edit(event.target.value)}/>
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

function PrivateNotes({ ownerId, dock, toggleDock, actions }: { ownerId: string; dock:NoteDock; toggleDock:()=>void; actions:NoteActions }) {
  const key = "xl.catalogue.notes.v1." + ownerId;
  const contentId = useId();
  const [notes, setNotes] = useState(() => readNotes(key));
  const [expanded, setExpanded] = useState(true);
  const [storageError, setStorageError] = useState(false);

  const sensors = useSensors(useSensor(GripPointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(notes));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [key, notes]);

  function addNote(source?: Note) {
    const note = { id: crypto.randomUUID(), text: source?.text ?? "", task: source?.task, pinned: false };
    setNotes(list => {
      if (list.length >= 30) return list;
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
        <button type="button" className="secondary" disabled={notes.length >= 30} onClick={() => addNote()}><Plus size={15}/> Add note</button>
      </div>
    </header>
    {storageError && <p role="alert">Local storage is unavailable. Notes will be lost when this page closes.</p>}
    <div id={contentId} className="smart-notes-content" hidden={!expanded}>
      {expanded && <>
        <p className="smart-local-note">Stored on this browser only. Not synced or shared with buyers. Avoid confidential details on shared devices.</p>
        {!notes.length ? <div className="smart-empty">No notes yet. Add a reminder for your next catalogue task.</div> :
          <DndContext sensors={sensors} collisionDetection={closestNoteCenter} onDragEnd={end}>
            <SortableContext items={notes.map(note => note.id)} strategy={rectSortingStrategy}>
              <div className="smart-note-grid">{notes.map((note, index) => <NoteCard key={note.id} note={note} position={index + 1}
                canMoveEarlier={notes[index - 1]?.pinned === note.pinned}
                canMoveLater={notes[index + 1]?.pinned === note.pinned}
                edit={text => setNotes(list => list.map(item => item.id === note.id ? { ...item, text } : item))}
                actions={actions} setTask={task=>setNotes(list=>list.map(item=>item.id===note.id?{...item,task}:item))}
                togglePin={() => togglePin(note)} remove={async () => {
                  if (await confirmAction("Delete this private note from this browser?"))
                    setNotes(list => list.filter(item => item.id !== note.id));
                }} duplicate={notes.length < 30 ? () => addNote(note) : undefined} move={delta => move(note.id, delta)}/>)}</div>
            </SortableContext>
          </DndContext>}
      </>}
    </div>
  </section>;
}

type Queue = "all"|"photos"|"rates"|"review"|"ready";
export function SmartDashboard({workspace,ownerId,loaded,records,issue,refresh,newProduct,importProducts,aiImport,evidence,photos,review,rates,edit,productActions,board,products,collections,customers,share,builder}:{workspace:Workspace;ownerId:string;loaded:boolean;records:boolean;issue:string;refresh:()=>void;newProduct:()=>void;importProducts:()=>void;aiImport:()=>void;evidence:()=>void;photos:()=>void;review:()=>void;rates:(ids:string[])=>void;edit:(family:Family,variantId?:string)=>void;productActions:ProductActions;board:()=>void;products:()=>void;collections:()=>void;customers:()=>void;share:()=>void;builder:()=>void}) {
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
  function showQueue(next:Queue){Q(next);S("");L(8);queueRef.current?.scrollIntoView({block:"start",behavior:"instant"})}
  const variants=useMemo(()=>workspace.families.flatMap(variantsOf),[workspace.families]);
  const photoMissing=variants.filter(v=>!v.photo),rateMissing=variants.filter(v=>!v.rate||!validPrice(v.rate));
  const unverified=variants.filter(v=>!v.ready);
  const ready=variants.filter(v=>v.ready&&!!v.photo);
  const percent=variants.length?Math.round(ready.length/variants.length*100):0;
  const familyById=useMemo(() => new Map(workspace.families.map(f=>[f.id,f])), [workspace.families]);
  function status(v:Product){return [!v.photo?"Photo missing":"",!v.rate||!validPrice(v.rate)?"Rate pending":"",!v.ready?"Review size":""].filter(Boolean)}
  const candidates=variants.filter(v=>(queue==="photos"?!v.photo:queue==="rates"?!v.rate||!validPrice(v.rate):queue==="review"?!v.ready:queue==="ready"?v.ready&&!!v.photo:status(v).length>0)&&[v.name,v.brand,v.variant,v.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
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
  const readiness = <section key="readiness" className="smart-panel smart-readiness"><div><p className="smart-eyebrow">BUYER READINESS</p><h2>{percent}% ready</h2><p>{ready.length} of {variants.length} variants verified with photos</p></div><ReadinessProgress percent={percent}/><div className="smart-progress-foot"><span>{unverified.length} awaiting review</span><button type="button" className="secondary" disabled={!variants.length} onClick={review}>Review catalogue</button></div><small>Rate completeness is tracked separately. Missing counts may overlap.</small></section>;
  const quickActions = <section key="quick" className="smart-panel smart-quick"><header><div><p className="smart-eyebrow">CREATE & SHARE</p><h2>Quick actions</h2></div></header><div className="smart-action-grid"><button type="button" className="secondary" onClick={board}>Visual product board</button><button type="button" className="secondary" onClick={builder}>Catalogue builder</button><button type="button" className="secondary" onClick={importProducts}>Import products</button><button type="button" className="secondary ai-entry-action" onClick={aiImport}>AI-assisted import</button><button type="button" className="secondary ai-entry-action" disabled={!records} onClick={evidence}>Source evidence review</button><button type="button" className="secondary" disabled={!records} onClick={photos}>Add photos</button><button type="button" className="secondary" disabled={!rateMissing.length} onClick={()=>rates(rateMissing.map(v=>v.id))}>Fill missing rates</button><button type="button" className="primary" disabled={!records||!ready.length} onClick={share}><Send size={16}/> Share catalogue</button></div></section>;
  return <main className="workspace-page smart-dashboard">
    <header className="smart-dashboard-heading"><div><p className="smart-eyebrow">CATALOGUE PRODUCTION</p><h1>Dashboard</h1><p>Everything you need to prepare, review and share your catalogue.</p></div><div className="smart-dashboard-actions">
      {loaded && <MoreMenu name="Dashboard layout" actions={[
        { label: actionsFirst ? "Show readiness first" : "Show quick actions first", run: () => updatePanelOrder(!actionsFirst) },
        { label: stackPanels ? "Show panels side by side" : "Stack panels", run: () => updatePanelColumns(!stackPanels) },
        { label: "Reset dashboard layout", disabled: !actionsFirst && !stackPanels && dock === "bottom", run: () => {
          updatePanelOrder(false);
          updatePanelColumns(false);
          updateDock("bottom");
        } },
      ]} />}
      <button type="button" className="primary" disabled={!loaded} onClick={newProduct}><Plus size={18}/> Start entry</button>
    </div></header>
    <StatusLegend/>
    {issue&&<p role="alert">{issue} <button type="button" className="secondary" onClick={refresh}>Refresh</button></p>}
    {!loaded?<p role="status">Loading workspace...</p>:<>
      <div className="smart-stat-grid">{stats.map(({label,value,detail,Icon,tone,run})=><button type="button" className="smart-stat" data-tone={tone} onClick={run} key={label}><span className="smart-stat-icon"><Icon size={19}/></span><span className="smart-stat-label">{label}</span><strong>{value.toLocaleString("en-IN")}</strong><small>{detail}</small></button>)}</div>
      <div className="smart-dashboard-mid" data-stack={stackPanels}>{actionsFirst ? [quickActions, readiness] : [readiness, quickActions]}</div>
      {dock==="top"&&<PrivateNotes key={ownerId} ownerId={ownerId} dock={dock} toggleDock={toggleDock} actions={noteActions}/>}
      <section ref={queueRef} className="smart-panel smart-queue"><header><div><p className="smart-eyebrow">WORK QUEUE</p><h2>{queue==="ready"?"Ready variants":"What needs attention?"}</h2><p>{queue==="ready"?"Verified variants with a photo.":"Open a product to complete its actual details."}</p></div><span className="smart-queue-count">{candidates.length} variants</span></header><div className="smart-queue-toolbar"><div className="smart-filter" role="group" aria-label="Work queue filters">{([["all","All pending"],["photos","Photos"],["rates","Rates"],["review","Review"],["ready","Ready"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={queue===id} onClick={()=>{Q(id);L(8)}}>{label}</button>)}</div><input aria-label="Search pending products" value={search} placeholder="Search pending products" onChange={e=>{S(e.target.value);L(8)}}/></div>
      {candidates.length?<div className="smart-queue-list">{candidates.slice(0,limit).map(v=><article className="smart-queue-item" key={v.id}>{v.photo?<img src={v.photo} alt="" loading="lazy"/>:<div className="smart-missing-photo"><ImagePlus size={22}/></div>}<div className="smart-item-info"><strong>{v.name}</strong><small>{[v.brand,v.variant,v.unit].filter(Boolean).join(" / ")}</small><CategoryLabel category={v.category} departments={workspace.departments}/><div className="smart-item-states">{queue==="ready"&&<span data-tone="success">Ready</span>}{status(v).map(label=><span key={label} data-tone={label==="Review size"?"pending":"missing"}>{label}</span>)}</div></div><button type="button" className="secondary edit-action" onClick={()=>{const family=familyById.get(v.familyId);if(family)edit(family,v.id)}}><Pencil size={14}/> Edit</button><ProductMenu {...productActions} family={familyById.get(v.familyId)!} rates={()=>rates([v.id])}/></article>)}</div>:<div className="smart-empty">{search?"No matching products.":queue==="ready"?"No ready variants yet.":variants.length?"No pending variants in this view.":"Add or import your first product to get started."}</div>}
      {candidates.length>limit&&<button type="button" className="secondary" onClick={()=>L(n=>n+12)}>Show more</button>}</section>
    </>}
    {(dock==="bottom"||!loaded)&&<PrivateNotes key={ownerId} ownerId={ownerId} dock={dock} toggleDock={toggleDock} actions={noteActions}/>}
  </main>;
}

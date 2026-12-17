import type { PhotoTarget } from "../product-entry/SizePhotoRun";
import { useBackLayer } from "../../workspace-history";
import { CollectionNames } from "./CollectionNames";
import { brandKey, effectiveMedia } from "../../../shared/brands.mjs";
import { useState, useRef, useLayoutEffect, useMemo, useEffect, useId } from "react";
import type { Ref } from "react";
import { LayoutGrid, Columns3, List, Search, Package, Pencil, Image as ImageIcon, SlidersHorizontal } from "lucide-react";
import type { Family, Workspace } from "../../model";
import { departmentNames, departmentOf, money } from "../../model";
import { CategoryIcon, CategoryLabel, MoreMenu } from "../../ui";
import { labels } from "../../labels";
import { masterEntryStatus } from "../taxonomy/master-labels";
import { ProductName, ShareProduct, SizeDetails, useShareCards } from "./ProductAccess";
import { ProductBoard } from "./ProductBoard";
import { VariantSummary } from "./VariantSummary";
import { ProductMenu } from "./ProductActions";
import type { ProductActions } from "./ProductActions";
import { brandView, hasIssue, matchingSizes, catalogueView, collectionTiles, productPhoto, productReadiness, rateSummary } from "./view.mjs";
import type { CatalogueFilters, CatalogueReadiness } from "./view.mjs";

type Props = {
  workspace: Workspace; loaded: boolean; view: "grid" | "list" | "board"; setView: (mode: "grid" | "list" | "board") => void; mode: "products" | "collections";
  filters: CatalogueFilters; changeFilters: (filters: CatalogueFilters) => void;
  query: string; setQuery: (value: string) => void; searchRef: Ref<HTMLInputElement>;
  addPhotos: (targets:PhotoTarget[]) => void;
  edit: (family: Family, variantId?: string) => void;
  review: (family: Family, readyVariantId: string) => void;
  snapshot: (variantId: string) => void;
  productActions: ProductActions;
  rates: (family: Family) => void; bulkRates:(ids:string[])=>void; newProduct: () => void;
  createCollection: (familyIds?: string[]) => void; manageCollection: (name: string) => void;
  openCollection: (name: string) => void;
  duplicateCollection: (name: string) => void;
  editCollectionDraft: (id: string) => void;
};
const states = {draft: labels.readiness.draft, partial: labels.readiness.mixed, ready: labels.readiness.ready};
function Rates({family}: {family: Family}) {
  const summary = rateSummary(family), mrp = rateSummary(family,"mrp");
  return <div className="catalogue-rates">
    {summary.ranges.length ? summary.ranges.map(range => <div key={range.unit}>
      <strong>{money(range.low)}{Number(range.low) !== Number(range.high) ? " – " + money(range.high) : ""}</strong>
      <small> / {range.unit}</small>
    </div>) : summary.missing || !family.variants.length ? <small data-tone="missing">Rate pending</small> : <small>Ask for quote</small>}
    {mrp.ranges.map(range=><small key={"mrp-"+range.unit}>MRP {money(range.low)}{Number(range.low)!==Number(range.high)?" – "+money(range.high):""} / {range.unit}</small>)}
    {summary.missing > 0 && summary.ranges.length > 0 && <small data-tone="missing">{summary.missing} {summary.missing === 1 ? "rate" : "rates"} pending</small>}
  </div>;
}
export function CatalogueBrowser({workspace, loaded, view, setView, mode, filters, changeFilters, query, setQuery, searchRef, addPhotos, edit, review, snapshot, productActions, rates, bulkRates, newProduct, createCollection, manageCollection, openCollection, duplicateCollection, editCollectionDraft}: Props) {
  const [expanded, setExpanded] = useState<string>();
  const cards = useShareCards(workspace);
  const [showFilters, setShowFilters] = useState(false);
  const filterPanel = useId();
  const filterTrigger = useRef<HTMLButtonElement>(null);
  function hideFilters() {
    setShowFilters(false);
    filterTrigger.current?.focus();
  }
  useBackLayer(showFilters && mode === "products", hideFilters);
  useEffect(() => {
    if (mode !== "products") setShowFilters(false);
  }, [mode]);
  const boardRef=useRef<HTMLElement>(null);
  useLayoutEffect(()=>{if(view==="board"&&loaded&&mode==="products") boardRef.current?.scrollIntoView({block:"start",behavior:"instant"})},[view,loaded,mode]);
  const items = useMemo(() => mode === "products" ? catalogueView(workspace, {...filters, query, issue:""}) : [], [mode, workspace, filters, query]);
  const issue = filters.issue;
  const visible = useMemo(() => filters.brand ? items.map(f => brandView(f, filters.brand)) : items, [items, filters.brand]);
  const families = useMemo(() => issue ? items.filter((_, i) => hasIssue(visible[i], issue)) : items, [items, visible, issue]);
  useBackLayer(mode === "products" && view !== "board" && !!expanded && families.some(f => f.id === expanded), () => {
    boardRef.current?.querySelector<HTMLButtonElement>('.size-disclosure[aria-expanded=true]')?.focus();
    setExpanded(undefined);
  });
  const [page, setPage] = useState({ key: "", limit: 48 });
  const filterKey = JSON.stringify({...filters, query});
  const limit = page.key === filterKey ? page.limit : 48;
  const scopeKey = JSON.stringify([mode,filterKey]);
  const [selectionState,setSelectionState]=useState<{key:string;ids:string[]}>({key:"",ids:[]});
  const selected = useMemo(()=>new Set(selectionState.key===scopeKey?selectionState.ids:[]),[selectionState,scopeKey]);
  const active=useMemo(()=>families.filter(f=>selected.has(f.id)),[families,selected]);
  useEffect(()=>{
    setSelectionState(old=>{
      if(old.key!==scopeKey)return {key:scopeKey,ids:[]};
      const available=new Set(families.map(f=>f.id));
      const ids=old.ids.filter(id=>available.has(id));
      return ids.length===old.ids.length?old:{key:scopeKey,ids};
    });
  },[scopeKey,families]);
  function toggleSelection(id:string,checked:boolean){
    setSelectionState(old=>{
      const ids=old.key===scopeKey?old.ids:[];
      return {key:scopeKey,ids:checked?[...new Set([...ids,id])]:ids.filter(value=>value!==id)};
    });
  }
  const selectedVariantIds=useMemo(()=>active.flatMap(f=>f.variants.filter(v=>!filters.brand||(filters.brand===":unbranded"?!brandKey(v.brand):"brand:"+brandKey(v.brand)===filters.brand)).map(v=>v.id)),[active,filters.brand]);
  const nextProductIndex = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (nextProductIndex.current === null) return;
    boardRef.current?.querySelectorAll<HTMLButtonElement>(".catalogue-photo-button")[nextProductIndex.current]?.focus();
    nextProductIndex.current = null;
  }, [limit]);
  const allTiles = useMemo(() => mode === "collections" ? collectionTiles(workspace) : [], [mode, workspace]);
  const search = query.trim().toLowerCase();
  const searchWords = search.split(/\s+/).filter(Boolean);
  const searchSizes = (shown: Family) => searchWords.length
    ? matchingSizes(shown, departmentOf(workspace.departments, shown.category), searchWords)
    : shown.variants;
  const photoTargets = filters.issue === "missing-photo" ? (active.length ? active : families).map(f => ({
    familyId:f.id, ids:searchSizes(brandView(f,filters.brand)).filter(v=>!effectiveMedia(f,v).photo).map(v=>v.id)
  })).filter(target=>target.ids.length) : [];
  const tiles = allTiles.filter(tile => tile.name.toLowerCase().includes(search));
  const draftTiles = workspace.collectionDrafts?.filter(draft => draft.name.toLowerCase().includes(search)) ?? [];
  const departments = departmentNames(workspace.departments, workspace.departmentOrder);
  const categories = filters.department ? workspace.departments[filters.department] ?? [] : departments.flatMap(name => workspace.departments[name] ?? []);
  const brands = useMemo(() => new Map(workspace.families.flatMap(family=>family.variants.filter(v=>v.brand).map(v=>[brandKey(v.brand),v.brand!] as const))), [workspace.families]);
  const issues = useMemo(() => {
    return ([
      ["", "All"], ["missing-photo", "Missing photos"], ["missing-rate", "Missing rates"], ["draft", "Has drafts"]
    ] as const).map(([key,label]) => ({key, label, count: key ? visible.filter(f => hasIssue(f,key)).length : visible.length}));
  }, [visible]);
  const selectAll = () => setSelectionState({key:scopeKey,ids:families.map(f=>f.id)});
  const selectButton = <button type="button" className="link select-results" onClick={selectAll}
    disabled={active.length===families.length} title="Select all matching products, including products further down the list">Select filtered</button>;
  const applied = [filters.department, filters.category, filters.brand === ":unbranded" ? "Unbranded" : brands.get(filters.brand || ""),
    filters.collection, filters.readiness && states[filters.readiness], filters.issue === "review" && "Needs review",
    filters.sort === "category" ? "By category" : filters.sort === "name-desc" && "Z to A"].filter(Boolean);
  const filterCount = [filters.department, filters.category, filters.brand, filters.collection, filters.readiness, filters.issue,
    filters.sort && filters.sort !== "name-asc"].filter(Boolean).length;
  const filtered = !!(query.trim() || filterCount);
  const clear = () => {changeFilters({}); setQuery("");};
  return <section ref={boardRef} className="catalogue-browser" aria-label={mode === "products" ? "Product catalogue" : "Collections"}>
    <div className="catalogue-toolbar" data-mode={mode} data-filtered={filtered}>
      <div className="catalogue-search-row">
        <div className="searchpad">
          <div className="search"><Search size={17} aria-hidden="true" /><input type="search" ref={searchRef} aria-label={mode === "products" ? "Search products" : "Search collections"} placeholder={mode === "products" ? "Name, brand, size or SKU" : "Search collections"} value={query} onChange={event => setQuery(event.target.value)} /></div>
        </div>
        {mode === "products" && <button type="button" className="secondary" ref={filterTrigger} aria-expanded={showFilters} aria-controls={filterPanel}
          onClick={() => setShowFilters(open => !open)}><SlidersHorizontal size={16} aria-hidden="true" /> Filters{filterCount ? " (" + filterCount + ")" : ""}</button>}
      </div>
      {mode === "products" ? <>
        <div className="catalogue-filters" id={filterPanel} hidden={!showFilters}
          onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented) hideFilters(); }}>
          <label>Department<select aria-label="Filter by department" value={filters.department ?? ""} onChange={event => changeFilters({...filters, department:event.target.value, category:""})}><option value="">All departments</option>{departments.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Category<select aria-label="Filter by category" value={filters.category ?? ""} onChange={event => changeFilters({...filters,category:event.target.value})}><option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Brand<select aria-label="Filter by brand" value={filters.brand??""} onChange={event=>changeFilters({...filters,brand:event.target.value})}><option value="">All brands</option><option value=":unbranded">Unbranded</option>{[...brands].sort((a,b)=>a[1].localeCompare(b[1])).map(([key,name])=><option key={key} value={"brand:"+key}>{name}</option>)}</select></label>
          <label>Collection<select aria-label="Filter by collection" value={filters.collection ?? ""} onChange={event => changeFilters({...filters,collection:event.target.value})}><option value="">All collections</option>{workspace.collections.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Status<select aria-label="Filter by status" value={filters.readiness ?? ""} onChange={event => changeFilters({...filters,readiness:event.target.value as CatalogueReadiness | ""})}><option value="">All statuses</option><option value="ready">Ready</option><option value="partial">Partly ready</option><option value="draft">Draft</option></select></label>
          <label>Size issue<select aria-label="Filter by size issue" value={filters.issue ?? ""} onChange={event => changeFilters({...filters, issue: event.target.value as CatalogueFilters["issue"]})}><option value="">Any</option><option value="draft">Has draft sizes</option><option value="missing-photo">Sizes without photo</option><option value="missing-rate">Sizes without rate</option><option value="review">Sizes need review</option></select></label>
          <label>Sort by<select aria-label="Sort products" value={filters.sort ?? "name-asc"} onChange={event => changeFilters({...filters, sort:event.target.value as CatalogueFilters["sort"]})}><option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option><option value="category">Category</option></select></label>
        </div>
        <div className="catalogue-toolbar-end">
          <div className="catalogue-view-toggle" aria-label="Product view">
            <button className="secondary" type="button" aria-label="Board view" aria-pressed={view==="board"} onClick={()=>setView("board")}><Columns3 size={17} aria-hidden="true"/>Board</button>
            <button className="secondary" type="button" aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={17} aria-hidden="true" /> List</button>
            <button className="secondary" type="button" aria-label="Cards view" aria-pressed={view === "grid"} onClick={() => setView("grid")}><LayoutGrid size={17} aria-hidden="true" /> Cards</button>
          </div>
        </div>
        <div className="product-quick">
          <div className="issue-filters" role="group" aria-label="Show products by issue">
            {issues.map(({key,label,count}) => <button key={key} type="button" data-issue={key} aria-pressed={(filters.issue||"")===key}
              onClick={()=>changeFilters({...filters,issue:key})}>{label} <b>{count}</b></button>)}
          </div>
          <div className="result-actions">
            <small aria-live="polite">{families.length} of {workspace.families.length} products</small>
            {filtered && <button className="link" type="button" onClick={clear}>Clear filters</button>}
            {!!families.length && !active.length && selectButton}
          </div>
        </div>
        {!!applied.length && !showFilters && <small className="active-filters">{applied.join(" · ")}</small>}
      </> : <div className="catalogue-toolbar-end"><small aria-live="polite">{tiles.length} {tiles.length === 1 ? "collection" : "collections"}
          {draftTiles.length > 0 && " · " + draftTiles.length + (draftTiles.length === 1 ? " private draft" : " private drafts")}</small><button type="button" className="secondary" disabled={!loaded} onClick={() => createCollection()}>Create collection</button></div>}
    </div>
    {!loaded ? <p className="catalogue-loading" role="status">Loading catalogue…</p> : mode === "products" ? <>
      {photoTargets.length>0 && <div className="run-start">
        <span>{photoTargets.length} {active.length?"selected ":""}{photoTargets.length===1?"product":"products"} · {photoTargets.reduce((count,item)=>count+item.ids.length,0)} missing</span>
        <button type="button" className="primary" onClick={()=>addPhotos(photoTargets)}><ImageIcon size={16} aria-hidden="true"/>Add size photos</button>
      </div>}
      {!!active.length&&<section className="catalogue-bulk" data-has-selection={active.length>0} aria-label="Product selection actions">
        <div className="board-bulk">
          <strong aria-live="polite">{active.length} selected</strong>
          {selectButton}
          {active.length > 0 && <><button type="button" className="secondary" onClick={()=>setSelectionState({key:scopeKey,ids:[]})}>Clear selection</button>
          <button type="button" className="primary" disabled={!selectedVariantIds.length} onClick={()=>bulkRates(selectedVariantIds)}>Update selected rates ({active.length})</button>
          <button type="button" className="secondary" onClick={() => createCollection(active.map(family => family.id))}>Create collection from selection</button>
          {productActions.archive&&<button type="button" className="secondary" onClick={()=>productActions.archive?.(active.map(f=>f.id))}>Archive selected products ({active.length})</button>}</>}
        </div>
        {active.length > 0 && <small>Selection includes {active.length} of {families.length} matching products. Rate updates include {selectedVariantIds.length} matching variants.{filters.brand&&productActions.archive?" Archiving applies to entire products, including other brands.":""}</small>}
      </section>}
      {view==="board" ? <ProductBoard key={filterKey} cards={cards} snapshot={snapshot} searchSizes={searchSizes} families={families} workspace={workspace} brand={filters.brand} edit={edit} review={review} productActions={productActions} bulkRates={bulkRates} selected={selected} toggleSelection={toggleSelection}/> : families.length ? <><div className="rows catalogue-products" data-view={view}>
        {families.slice(0, limit).map(family => {
          const shown = brandView(family, filters.brand);
          const matches = searchSizes(shown);
          const target = matches.find(v => cards.has(v.id));
          const state = productReadiness(shown);
          const photo = target ? cards.get(target.id)?.photo : filters.brand || search
            ? matches.map(v => effectiveMedia(family,v).photo).find(Boolean) : productPhoto(family);
          const initialSize = filters.brand || search ? matches[0]?.id : undefined;
          const draft = shown.variants.find(variant => !variant.ready);
          return <article className="product-row catalogue-card" key={family.id} data-product-id={family.id} data-catalogue-state={state} data-selected={selected.has(family.id)}>
            <label className="catalogue-selection">
              <input type="checkbox" checked={selected.has(family.id)}
                onChange={e=>toggleSelection(family.id,e.target.checked)} aria-label={"Select "+family.name}/>
            </label>
            <button type="button" className="catalogue-photo-button" aria-label={"Open " + family.name} onClick={() => edit(family, initialSize)}>
              {photo ? <img className="thumb" src={photo} alt="" loading="lazy" /> : <CategoryIcon category={family.category} />}
            </button>
            <div className="catalogue-card-body">
              <div className="catalogue-card-heading">
                <h3><ProductName name={family.name} expanded={expanded === family.id}
                  toggle={() => setExpanded(expanded === family.id ? undefined : family.id)} /></h3>
                <span className="readiness" data-state={state} data-ready={state === "ready"}>{states[state]}</span>
              </div>
              <div className="catalogue-card-meta">
                <small><CategoryLabel category={family.category} departments={workspace.departments}/> · {shown.variants.length} {shown.variants.length === 1 ? "variant" : "variants"}</small>
                {shown.variants.some(v=>!effectiveMedia(family,v).photo)&&<small className="product-missing" data-tone="missing">! Photo missing</small>}
                {family.photo&&family.photoTypes?.[family.photo]&&family.photoTypes[family.photo]!=="Real product"&&<small className="product-missing" data-tone="missing">! Photo needs review</small>}
              </div>
              <VariantSummary name={family.name} variants={shown.variants} />
              <CollectionNames names={family.collections}/>
              <Rates family={shown} />
              <div className="catalogue-card-actions">
                <button className="secondary edit-action" type="button" aria-label={"Edit " + family.name} onClick={() => edit(family, initialSize)}><Pencil size={17} aria-hidden="true" /> Edit</button>
                {draft && <button type="button" className="secondary mark-ready" onClick={() => review(family, draft.id)}>{labels.readiness.mark}</button>}
                <ShareProduct name={family.name} variant={target} snapshot={snapshot} />
                <ProductMenu {...productActions} family={family} rates={() => rates(shown)} />
              </div>
            </div>
            {expanded === family.id && <SizeDetails family={family} variants={shown.variants}
              cards={cards} snapshot={snapshot} edit={edit} />}
          </article>;
        })}
      </div>{families.length > limit && <button type="button" className="secondary catalogue-more-products" onClick={() => { nextProductIndex.current = limit; setPage({ key: filterKey, limit: limit + 48 }); }}>Show more products</button>}</> : <div className="empty panel"><Package size={36} aria-hidden="true" /><p>{workspace.families.length ? "No products match these filters." : labels.empty.products}</p>
        <button type="button" className="secondary" onClick={workspace.families.length ? clear : newProduct}>{workspace.families.length ? "Clear filters" : labels.empty.addProduct}</button></div>}
    </> : tiles.length || draftTiles.length ? <div className="catalogue-collections">{tiles.map(tile => {

      const status = masterEntryStatus(workspace.departments, "collection", tile.name);
      return <article key={tile.name} className="collection-tile panel">
      <button type="button" className="collection-open" onClick={() => openCollection(tile.name)} aria-description="Open collection">
        <span className="collection-thumb" aria-hidden="true">
          {tile.photo ? <img src={tile.photo} alt="" loading="lazy"/> : <ImageIcon size={18}/>}
        </span>
        <span>
          <b>{tile.name}</b>
          <small>{tile.count ? `${tile.count} ${tile.count === 1 ? "product" : "products"} · ${tile.ready} Ready ${tile.ready === 1 ? "size" : "sizes"}` : "Empty"}
            {status && ` · ${status}`}
          </small>
        </span>
      </button>
      <div className="collection-tile-actions">
        <button type="button" className="link" aria-label={tile.count ? `Manage collection ${tile.name}` : `Add products to ${tile.name}`} onClick={() => manageCollection(tile.name)}>
          {tile.count ? "Manage" : "Add products"}
        </button>
        <MoreMenu compact name={`Actions for collection ${tile.name}`} actions={[
          { label: "Duplicate as private draft", run: () => duplicateCollection(tile.name) },
        ]} />
      </div>
    </article>;
    })}
    {draftTiles.map(draft => <article key={draft.id} className="collection-tile panel collection-private-draft">
      <b>{draft.name}</b>
      <small data-tone="pending">Private draft · {draft.familyIds.length} selected {draft.familyIds.length === 1 ? "product" : "products"}</small>
      <button type="button" className="link" aria-label={`Edit private draft ${draft.name}`} onClick={() => editCollectionDraft(draft.id)}>Edit private draft</button>
    </article>)}</div> : <div className="empty panel"><Package size={32} aria-hidden="true" /><p>{query.trim() ? "No collections match this search." : "No collections yet."}</p><button type="button" className="secondary" onClick={query.trim() ? () => setQuery("") : () => createCollection()}>{query.trim() ? "Clear search" : "Create collection"}</button></div>}
  </section>;
}

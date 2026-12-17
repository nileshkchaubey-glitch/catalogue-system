import { brandView, needsRate } from "./view.mjs";
import { useBackLayer } from "../../workspace-history";
import { CollectionNames } from "./CollectionNames";
import {useMemo,useState} from "react";
import {brandKey} from "../../../shared/brands.mjs";
import {ImagePlus,Tags,Check,Package,Pencil} from "lucide-react";
import type {Family,Workspace} from "../../model";
import {variantsOf,money} from "../../model";
import {validPrice} from "../../pricing";
import {CategoryLabel} from "../../ui";
import { ProductName, ShareProduct, SizeDetails, type ShareCards } from "./ProductAccess";
import { ProductMenu } from "./ProductActions";
import { VariantSummary } from "./VariantSummary";
import type { ProductActions } from "./ProductActions";

export function boardLane(family:Family) {
  const variants=variantsOf(family);
  if(variants.some(v=>!v.photo))return "photos";
  if(variants.some(needsRate))return "rates";
  if(!variants.length||variants.some(v=>!v.ready))return "review";
  return "ready";
}
const lanes=[
  {id:"photos",label:"Missing photos",tone:"missing",Icon:ImagePlus},
  {id:"rates",label:"Pending rates",tone:"missing",Icon:Tags},
  {id:"review",label:"Needs review",tone:"pending",Icon:Package},
  {id:"ready",label:"Complete",tone:"success",Icon:Check}
] as const;
export function ProductBoard({families,workspace,brand,edit,review:reviewProduct,productActions,bulkRates,
  selected:selection,toggleSelection,cards,snapshot,searchSizes}:{
  families:Family[];workspace:Workspace;brand?:string;edit:(f:Family,variantId?:string)=>void;
  review:(f:Family,variantId:string)=>void;productActions:ProductActions;bulkRates:(ids:string[])=>void;
  selected:ReadonlySet<string>;toggleSelection:(id:string,checked:boolean)=>void;
  cards:ShareCards;snapshot:(id:string)=>void;searchSizes:(family:Family)=>Family["variants"];
}) {
  const [expanded,setExpanded] = useState<string>();
  useBackLayer(!!expanded && families.some(f => f.id === expanded), () => {
    document.querySelector<HTMLButtonElement>('.production-board .size-disclosure[aria-expanded=true]')?.focus();
    setExpanded(undefined);
  });
  const [limits,L]=useState<Record<string,number>>({});
  const grouped = useMemo(() => {
    const groups: Record<ReturnType<typeof boardLane>, Family[]> = {photos: [], rates: [], review: [], ready: []};
    for (const family of families) groups[boardLane(brandView(family, brand))].push(family);
    return groups;
  }, [families, brand]);
  const matchesBrand=(v:Family["variants"][number])=>!brand||(brand===":unbranded"?!brandKey(v.brand):"brand:"+brandKey(v.brand)===brand);
  return <section className="production-board" aria-label="Product production board">
    <header className="board-intro"><div><h2>Production board</h2><p>Products move to the next step as you finish their sizes. Only Ready sizes reach buyers. Rate changes follow your brand filter.</p></div></header>
    <div className="board-lanes">{lanes.map(({id,label,tone,Icon})=>{
      const items=grouped[id],limit=limits[id]||12;
      return <section className="production-lane" key={id} data-tone={items.length?tone:"neutral"} data-empty={!items.length} aria-label={label}><header><Icon size={18}/><h3>{label}</h3><span>{items.length}</span></header><div className="production-lane-items">
      {items.slice(0,limit).map(f=>{
        const variants = variantsOf(f);
        const matching = variants.filter(matchesBrand);
        const missingPhotos = matching.filter(v => !v.photo).length;
        const missingRates = matching.filter(needsRate).length;
        const review = matching.filter(v => !v.ready).length;
        const reviewVariant = matching.find(v => !v.ready);
        const matches = searchSizes({...f, variants:matching});
        const target = matches.find(v => cards.has(v.id));
        const photo = target ? cards.get(target.id)?.photo : matching.find(v => v.id===matches[0]?.id)?.photo;
        return <article key={f.id} className="production-card" data-family-id={f.id} data-selected={selection.has(f.id)}>
          <div className="production-card-top"><label className="board-selection"><input type="checkbox" checked={selection.has(f.id)} onChange={e=>toggleSelection(f.id,e.target.checked)} aria-label={"Select "+f.name}/></label><button className="production-photo" type="button" aria-label={"Open "+f.name} onClick={()=>edit(f, brand ? matching[0]?.id : undefined)}>{photo?<img src={photo} alt="" loading="lazy"/>:<ImagePlus size={24}/>}</button><div><strong><ProductName name={f.name} expanded={expanded === f.id} toggle={()=>setExpanded(expanded === f.id ? undefined : f.id)} /></strong><CategoryLabel category={f.category} departments={workspace.departments}/><small>{brand?matching.length+" of "+variants.length:variants.length} {variants.length===1?"variant":"variants"}</small></div></div>
          <VariantSummary name={f.name} variants={matching}/>
          <CollectionNames names={f.collections}/>
          <div className="production-card-status">{missingPhotos>0&&<span data-tone="missing">{missingPhotos} {missingPhotos === 1 ? "photo" : "photos"} missing</span>}{missingRates>0&&<span data-tone="missing">{missingRates} {missingRates === 1 ? "rate" : "rates"} pending</span>}{review>0&&<span data-tone="pending">{review} to review</span>}{id==="ready"&&<span data-tone="success">Complete</span>}</div>
          {matching.length===1&&matching[0].rate&&validPrice(matching[0].rate)&&<small>{money(matching[0].rate)} / {matching[0].unit}</small>}
          <div className="production-card-actions"><button type="button" className="secondary edit-action" aria-label={"Edit "+f.name} onClick={()=>edit(f, brand ? matching[0]?.id : undefined)}><Pencil size={14}/> Edit</button>{id==="rates"&&missingRates>0&&<button type="button" className="secondary" onClick={()=>bulkRates(matching.filter(needsRate).map(v=>v.id))}>Set rates</button>}{id==="review"&&reviewVariant&&<button type="button" className="secondary" onClick={()=>reviewProduct(f,reviewVariant.id)}>Review</button>}
            <ShareProduct name={f.name} variant={target} snapshot={snapshot} />
            <ProductMenu {...productActions} family={f} rates={()=>bulkRates(matching.map(v=>v.id))}/></div>
          {expanded === f.id && <SizeDetails family={f} variants={matching} cards={cards} snapshot={snapshot} edit={edit} />}
        </article>
      })}
      {!items.length&&<p className="board-empty">No products in this step.</p>}
      {items.length>limit&&<button type="button" className="secondary" onClick={()=>L(old=>({...old,[id]:limit+12}))}>Show more</button>}
      </div></section>
    })}</div>
  </section>
}

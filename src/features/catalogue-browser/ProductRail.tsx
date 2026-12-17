import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, History, Search } from "lucide-react";
import type { Family, Workspace } from "../../model";
import { CategoryIcon } from "../../ui";
import { catalogueView, productPhoto, productReadiness } from "./view.mjs";
import "./product-rail.css";

export function ProductRail({workspace,current,choose}:{
  workspace:Workspace; current:Family; choose:(family:Family)=>void
}) {
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(false);
  const [limit, setLimit] = useState(32);
  const list = useRef<HTMLDivElement>(null);
  const matches = useMemo(()=>{
    const rows = catalogueView(workspace,{query});
    if (!recent) return rows;
    const ids = new Set(rows.map(f=>f.id));
    return workspace.families.slice(-10).reverse().filter(f=>ids.has(f.id));
  },[workspace,query,recent]);
  const rows = matches.slice(0,limit);
  if (!rows.some(f=>f.id===current.id) && !recent && !query.trim()) rows.unshift(current);
  useLayoutEffect(()=>{
    const item = list.current?.querySelector<HTMLElement>("[aria-current=true]");
    if (item && list.current) list.current.scrollTop = item.offsetTop - 12;
  },[current.id]);
  return <aside className="product-rail" aria-label="Switch product">
    <div><h3>Products</h3>
      <button type="button" className="secondary" aria-pressed={recent} onClick={()=>{
        setRecent(!recent); setLimit(32); setQuery("");
      }}><History size={16} aria-hidden="true"/>Recent</button>
    </div>
    <div className="search"><Search size={17} aria-hidden="true"/>
      <input type="search" aria-label="Find another product" placeholder="Search products" value={query}
        onChange={e=>{setQuery(e.target.value); setLimit(32);}}/>
    </div>
    <div ref={list} className="product-rail-list">
      {rows.map(f=>{
        const photo=productPhoto(f), status=productReadiness(f);
        return <button type="button" key={f.id} aria-current={current.id===f.id} data-product={f.id}
          onClick={()=>{if(current.id!==f.id)choose(f);}}>
          {photo?<img loading="lazy" src={photo} alt=""/>:<CategoryIcon category={f.category}/>}
          <span><b>{f.name}</b><small>{f.category}</small>
            <small><FolderOpen size={14} aria-hidden="true"/>{f.collections.join(" · ")||"No catalogue"}</small>
          </span>
          <small data-status={status}>{status==="ready"?"Ready":status==="partial"?"Mixed":"Draft"}</small>
        </button>;
      })}
      {!rows.length && <p role="status">No products match this search.</p>}
      {matches.length>limit && <button className="link" type="button" onClick={()=>setLimit(n=>n+32)}>Show more products</button>}
    </div>
  </aside>;
}

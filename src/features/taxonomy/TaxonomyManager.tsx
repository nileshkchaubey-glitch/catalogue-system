import { useState, useRef, useId } from "react";
import type { Ref } from "react";
import type { Workspace } from "../../model";
import { departmentNames, fullCatalog } from "../../model";
import { confirmAction } from "../../confirm";
import { MoreMenu } from "../../ui";
import { masterEntryStatus } from "./master-labels";
import { planTaxonomy, readArchivedFamilies, reorderTaxonomy, taxonomySiblings } from "./taxonomy.mjs";
import type { TaxonomyKind, TaxonomyCommand } from "./taxonomy.mjs";

export function TaxonomyManager({workspace, profileId, records, formRef, save, close}: {
  workspace:Workspace; profileId:string; records:boolean; formRef:Ref<HTMLFormElement>;
  save:(workspace:Workspace,message:string)=>Promise<void>; close:()=>void;
}) {
  const [kind,setKind] = useState<TaxonomyKind>("department");
  const [action,setAction] = useState<TaxonomyCommand["action"]>("create");
  const [current,setCurrent] = useState("");
  const [name,setName] = useState("");
  const [firstCategory,setFirst] = useState("");
  const [department,setDepartment] = useState("");
  const [replacement,setReplacement] = useState("");
  const [busy,setBusy] = useState(false);
  const working = useRef(false);
  const [issue,setIssue] = useState("");
  const [movement,setMovement] = useState("");
  const [query,setQuery] = useState("");
  const operationName = useId();
  const departments = departmentNames(workspace.departments,workspace.departmentOrder);
  const categories = departments.flatMap(dept=>workspace.departments[dept]);
  const names = kind === "department" ? departments : kind === "category" ? categories : workspace.collections;
  const visibleNames = names.filter(value => value.toLowerCase().includes(query.trim().toLowerCase()));
  const productCount = (value:string) => workspace.families.filter(family=>kind === "department"
    ? workspace.departments[value]?.includes(family.category) : kind === "category" ? family.category === value : family.collections.includes(value)).length;
  const customerCount = (value:string) => workspace.customers.filter(c=>c.collection===value).length;
  const dirty = !!(name || firstCategory || current || replacement || department);
  const reset = () => {setCurrent("");setName("");setFirst("");setDepartment("");setReplacement("");setIssue("");};
  async function move(value:string, offset:-1|1) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setIssue("");
    try {
      const next = reorderTaxonomy(workspace,kind,value,offset);
      const siblings = taxonomySiblings(next,kind,value);
      await save(next,"Order saved.");
      setMovement(`${value} is now position ${siblings.indexOf(value)+1} of ${siblings.length}.`);
    } catch(error) {
      setIssue(error instanceof Error ? error.message : "Could not save order.");
    } finally {
      working.current = false;
      setBusy(false);
      requestAnimationFrame(() => {
        const name = `Actions for ${value}`;
        document.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(name)}"]`)?.focus({preventScroll:true});
      });
    }
  }
  function startRename(value: string) {
    reset();
    setAction("rename");
    setCurrent(value);
    setName(value);
    requestAnimationFrame(() => document.getElementById(operationName)?.focus());
  }
  async function submit() {
    if (working.current) return;
    working.current = true;setBusy(true);setIssue("");
    try {
      const command:TaxonomyCommand = {kind,action,current,name,firstCategory,department,replacement};
      const needsArchive = action !== "create" && !(kind === "department" && action === "rename");
      if (needsArchive && !records) throw Error("Archive verification requires the active record workspace. No changes saved.");
      const archived = needsArchive ? await readArchivedFamilies(async cursor => {
        const params = new URLSearchParams({kind:"family",archived:"true",limit:"100"});
        if (cursor) params.set("after",cursor);
        const response = await fetch("/api/records?"+params,{headers:{"X-Owner-Profile":profileId},cache:"no-store"});
        if(!response.ok) throw Error("Could not verify archived products. No changes saved.");
        return response.json();
      }) : null;
      const plan = planTaxonomy(workspace,command,archived);
      const title = action === "create" ? "Create "+kind+" "+name.trim()+"?" : action === "rename" ?
        "Rename "+kind+" "+current+" to "+name.trim()+"?" : "Delete "+kind+" "+current+"?";
      const effects = action === "create" ? "" : " Affected: "+plan.products+" active products, "+plan.customers+" customers, "+plan.presets+" saved presets"+(plan.draft?", one saved entry draft":"")+".";
      const detail = action === "delete" && kind === "department" ? " Removes "+plan.categories+" empty categories." :
        action === "delete" && kind === "collection" ? " Product memberships will be detached."+ (plan.customers ? " Customers will use "+replacement+"." : "")+" Existing prepared links retain their original snapshots; revoke them separately if needed." : "";
      if(!await confirmAction(title+effects+detail+" No products, prices or quotation history will be deleted.")) return;
      await save(plan.next, kind[0].toUpperCase()+kind.slice(1)+" "+(action==="create"?"created":action==="rename"?"renamed":"deleted")+".");
      close();
    } catch(error) {setIssue(error instanceof Error?error.message:"Could not update organization.");}
    finally {working.current=false;setBusy(false);}
  }
  return <form ref={formRef} className="fields taxonomy-manager" data-dirty={dirty} data-working={busy} onSubmit={event=>{event.preventDefault();void submit();}}>
    <p>Manage names and display order. Products, rates and archived records are protected.</p>
    <div className="taxonomy-kinds" role="group" aria-label="Organization type">{(["department","category","collection"] as const).map(value=>
      <button key={value} type="button" className="secondary" aria-pressed={kind===value} disabled={busy} onClick={()=>{setKind(value);setAction("create");setMovement("");setQuery("");reset();}}>{value==="category"?"Categories":value[0].toUpperCase()+value.slice(1)+"s"}</button>)}</div>
    {names.length > 8 && <label>Find {kind === "category" ? "a category" : "a collection"}
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
    </label>}
    <div className="taxonomy-directory" aria-label="Existing entries">{visibleNames.length ? visibleNames.map(value => {
      const siblings = taxonomySiblings(workspace,kind,value);
      const index = siblings.indexOf(value);
      const count = productCount(value);
      const status = masterEntryStatus(workspace.departments, kind, value);
      return <div className="taxonomy-entry" key={value}>
        <span><b>{value}</b><small>{kind === "collection" && !count ? "Empty" : `${count} ${count === 1 ? "product" : "products"}`}
          {kind === "collection" && ` · ${customerCount(value)} customers`}
          {kind === "department" && ` · ${workspace.departments[value].length} categories`}
          {status && ` · ${status}`}
        </small></span>
        <button className="secondary" type="button" disabled={busy} aria-label={"Rename "+value} onClick={()=>startRename(value)}>Rename</button>
        <MoreMenu compact name={`Actions for ${value}`} actions={[
          {label:"Move earlier",disabled:busy || index < 1,run:()=>void move(value,-1)},
          {label:"Move later",disabled:busy || index >= siblings.length-1,run:()=>void move(value,1)},
          {label:`Delete ${value}`,disabled:busy,danger:true,run:()=>{reset();setAction("delete");setCurrent(value);}},
        ]} />
      </div>;
    }) : <p>{names.length ? "No matching entries." : "No entries yet."}</p>}</div>
    <small role="status">{movement}</small>
    <section className="taxonomy-operation">
      <div className="taxonomy-operation-head"><h3>{action==="create"?"New "+kind:action==="rename"?"Rename "+current:"Delete "+current}</h3>{action!=="create"&&<button type="button" className="link" disabled={busy} onClick={()=>{reset();setAction("create");}}>New {kind}</button>}</div>
      {action!=="delete"&&<label>Name<input id={operationName} maxLength={100} value={name} data-field-state={name.trim()?"filled":"missing"} placeholder="Enter name" disabled={busy} required onChange={event=>setName(event.target.value)}/></label>}
      {action==="create"&&kind==="department"&&<label>First category<input maxLength={100} value={firstCategory} data-field-state={firstCategory.trim()?"filled":"missing"} placeholder="Enter category" required disabled={busy} onChange={event=>setFirst(event.target.value)}/></label>}
      {action==="create"&&kind==="category"&&<label>Department<select required value={department} disabled={busy} onChange={event=>setDepartment(event.target.value)}><option value="">Choose department</option>{departments.map(value=><option key={value}>{value}</option>)}</select></label>}
      {action==="delete"&&kind==="collection"&&customerCount(current)>0&&<label>Move affected customers to<select required value={replacement} disabled={busy} onChange={event=>setReplacement(event.target.value)}><option value="">Choose replacement</option>{[fullCatalog,...workspace.collections.filter(c=>c!==current)].map(value=><option key={value}>{value}</option>)}</select></label>}
      {action==="delete"&&kind!=="collection"&&<p>Only unused entries can be deleted. Reassign products before deleting their category or department.</p>}
      {action==="delete"&&kind==="collection"&&<p>Products remain in the catalogue. Existing prepared links are unchanged; manage them separately under Share links.</p>}
      {issue&&<p role="alert">{issue}</p>}
      <footer><button type="button" className="secondary" disabled={busy} onClick={()=>{reset();setAction("create");}}>Reset</button><button className="primary" disabled={busy||action!=="create"&&!current}>{busy?"Checking…":action==="create"?"Create "+kind:action==="rename"?"Review rename":"Review delete"}</button></footer>
    </section>
  </form>;
}

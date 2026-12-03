import { confirmAction } from "../../confirm";
import {NameSuggestion} from "./NameSuggestion";
import { useState } from "react";
import type { Workspace } from "../../model";
import { validExtractionProposal } from "../../../shared/extraction-proposal.mjs";
import { validPrice } from "../../pricing";
import { prepareNewProduct, sellingUnits } from "./entry";
import type { SellingUnit } from "./entry";
import { reviewedProductToEntry, extractionPrompt } from "./extraction-contract";
import { categorySuggestions } from "./ai-import-review";
import { AIProviderManager } from "./AIProviderManager";
import { LocalPdfInspection } from "./LocalPdfInspection";
import type { ExtractionJob, ExtractionProposalV1, ProposedField } from "./extraction-contract";

const MAX_SOURCE = 10 * 1024 * 1024;
type Save = (workspace: Workspace, message: string) => Promise<void>;

async function sha256(source: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await source.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function ExtractionReview({ workspace, profileId, save }: { workspace: Workspace; profileId:string; save: Save }) {
  const [proposalText, setProposalText] = useState("");
  const [source, setSource] = useState<Blob | null>(null);
  const [sourceName,setSourceName]=useState("");
  const [sourceRevision,setSourceRevision]=useState(0);
  const isPdf=!!source&&(source.type==="application/pdf"||/\.pdf$/i.test(sourceName));
  function chooseSource(file:File|null){
    setSource(file);setSourceRevision(n=>n+1);setSourceName(file?.name??"");setPrompt("");setCopyNotice("");setIssue("");
  }
  const [kind,setKind]=useState<ExtractionProposalV1["source"]["kind"]>("supplier-sheet");
  const [prompt,setPrompt]=useState("");
  const [copyNotice,setCopyNotice]=useState("");
  async function preparePrompt(){
    if(!source||busy)return;
    setIssue("");setPrompt("");setCopyNotice("");setBusy(true);
    try{
      if(!source.size||source.size>MAX_SOURCE)throw Error("Choose a non-empty source file up to 10 MiB.");
      setPrompt(extractionPrompt(kind,await sha256(source),Object.values(workspace.departments).flat(),isPdf?"pdf":"other"));
    }catch(error){setIssue((error as Error).message)}
    finally{setBusy(false)}
  }
  async function copyPrompt(){
    try{await navigator.clipboard.writeText(prompt);setCopyNotice("Prompt copied. Attach only the chosen source in ChatGPT.")}
    catch{setCopyNotice("Select and copy the prompt manually.")}
  }
  const [jobId, setJobId] = useState("");
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const jobs = workspace.extractionJobs ?? [];
  const job = jobs.find(item => item.id === jobId);

  async function sample() {
    const bytes = new Blob(["Synthetic item,Sample pack,Pack\n"], { type: "text/plain" });
    const sourceId = "synthetic-sheet";
    const field = (value: string | null, column: string) => ({ value, confidence: value === null ? null : 0.9,
      evidence: value === null ? [] : [{ sourceId, locator: "Row 1, " + column }] });
    const proposal: ExtractionProposalV1 = {
      schemaVersion: 1, proposalId: "synthetic-proposal", source: { id: sourceId, kind: "supplier-sheet", sha256: await sha256(bytes) },
      products: [{ name: field("Synthetic item", "A"), category: field(null, "B"), variants: [{
        size: field("Sample pack", "B"), unit: field("Pack", "C"), purchase: field(null, "D"), selling: field(null, "E"),
      }] }],
    };
    setSource(bytes);setSourceName("Synthetic example");setKind("supplier-sheet");setProposalText(JSON.stringify(proposal, null, 2)); setIssue("");setPrompt("");setCopyNotice("");
  }

  async function importProposal() {
    if (busy) return;
    setIssue(""); setBusy(true);
    try {
      if (proposalText.length > 240000) throw Error("Use a proposal smaller than 240 KB.");
      const proposal: unknown = JSON.parse(proposalText);
      if (!validExtractionProposal(proposal)) throw Error("Use an ExtractionProposalV1 JSON with evidence and confidence for each field.");
      if (!source || !source.size || source.size > MAX_SOURCE || await sha256(source) !== proposal.source.sha256)
        throw Error("Choose the original source file matching the proposal checksum (up to 10 MiB).");
      if (proposal.source.kind !== kind)
        throw Error("Select the source type matching the proposal before importing.");
      const existing = jobs.find(item => item.proposal.source.kind === proposal.source.kind && item.proposal.source.sha256 === proposal.source.sha256);
      if (existing) { setJobId(existing.id); return; }
      if (jobs.length >= 100) throw Error("This workspace has reached its extraction job limit.");
      const entry: ExtractionJob = { id: crypto.randomUUID(), version: 1, proposal, createdAt: new Date().toISOString(), state: "review" };
      await save({ ...workspace, extractionJobs: [...jobs, entry] }, "Extraction proposal saved privately.");
      setJobId(entry.id); setProposalText(""); setSource(null);setSourceName("");setPrompt("");setCopyNotice("");
    } catch (error) { setIssue(error instanceof SyntaxError ? "Enter valid proposal JSON." : (error as Error).message); }
    finally { setBusy(false); }
  }

  if (job) return <section className="fields">
    <ReviewJob key={job.id} job={job} workspace={workspace} save={save} back={() => setJobId("")} />
  </section>;
  return <section className="fields" data-dirty={!!source || !!proposalText.trim()} data-working={busy}>
    <h3>Source evidence review</h3>
    <details className="fold"><summary>AI provider settings</summary><AIProviderManager key={profileId} profileId={profileId} compact pilot={{source,kind,busy,setBusy,onProposal:proposal=>setProposalText(JSON.stringify(proposal,null,2))}} /></details>
    <p>Manual path: choose an original file, generate a matching prompt, then use ChatGPT to prepare the proposal. The manual path does not upload the source. The optional synthetic-image pilot sends a source only after explicit consent.</p>
    <p className="muted">The checksum matches file bytes, not the accuracy of AI claims. Review every field against the original. This evidence format supports name, category, size, unit, purchase and selling prices; use guided TSV for brand and MRP.</p>
    <form className="fields" onSubmit={event => { event.preventDefault(); void importProposal(); }}>
      <label>Original source file<input type="file" disabled={busy} onChange={event => chooseSource(event.target.files?.[0] ?? null)} /></label>
      {source&&<section className="evidence-source-summary" aria-label="Selected source">
        <b>{sourceName||"Selected source"}</b>
        <small>{Math.max(1,Math.ceil(source.size/1024))} KiB · {isPdf?"PDF document":source.type==="image/png"||source.type==="image/jpeg"?"Image":"Original file"}</small>
        {(!source.size||source.size>MAX_SOURCE)&&<p role="alert">Choose a non-empty file up to 10 MiB.</p>}
        {isPdf&&<p>PDFs use manual evidence review. Attach the original PDF in ChatGPT and check every page reference. Automatic PDF extraction is not enabled.</p>}
        {isPdf&&source.size>0&&source.size<=MAX_SOURCE&&<LocalPdfInspection key={sourceRevision} source={source} kind={kind} categories={Object.values(workspace.departments).flat()} disabled={busy} hasProposal={!!proposalText.trim()} onProposal={p=>setProposalText(JSON.stringify(p,null,2))}/>}
        {proposalText.trim()&&<small>Existing proposal text is retained. Its checksum and source type must match before import.</small>}
      </section>}
      <label>Source type<select value={kind} disabled={busy} onChange={event=>{setKind(event.target.value as ExtractionProposalV1["source"]["kind"]);setPrompt("");setCopyNotice("")}}><option value="supplier-sheet">Supplier catalogue or spreadsheet</option><option value="invoice">Invoice</option><option value="product-photo">Product photograph</option></select></label>
      <button type="button" className="secondary" disabled={busy||!source||!source.size||source.size>MAX_SOURCE} onClick={()=>void preparePrompt()}>Prepare evidence prompt</button>
      {prompt&&<div className="fields evidence-prompt">
        <label>Evidence prompt<textarea aria-label="Evidence prompt" rows={6} value={prompt} readOnly onFocus={e=>e.target.select()}/></label>
        <div className="card-actions"><button type="button" className="secondary" onClick={()=>void copyPrompt()}>Copy evidence prompt</button><a className="secondary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a></div>
        {copyNotice&&<small role="status">{copyNotice}</small>}
      </div>}
      <label>Proposal JSON<textarea aria-label="Proposal JSON" rows={5} maxLength={240000} disabled={busy} value={proposalText} onChange={event => setProposalText(event.target.value)} /></label>
      <div className="top-actions"><button type="button" className="secondary" disabled={busy} onClick={() => void sample()}>Load synthetic example</button>
        <button className="primary" disabled={busy || !proposalText.trim() || !source || !source.size || source.size>MAX_SOURCE}>Import proposal</button></div>
    </form>
    {issue && <p role="alert">{issue}</p>}
    {jobs.map(item => <button className="secondary" key={item.id} onClick={() => setJobId(item.id)}>
      {item.proposal.products[0].name.value || "Extraction proposal"} · {item.state === "applied" ? "Applied" : "Needs review"}
    </button>)}
  </section>;
}

function Evidence({ field }: { field: ProposedField<string> }) {
  return <small>{field.value === null ? "Unknown" : field.confidence === null ? "Confidence unavailable" :
    `${Math.round(field.confidence * 100)}% confidence`}
    {field.evidence.map((source, index) => <span key={index}> · {source.locator}{source.excerpt && ` (${source.excerpt})`}</span>)}</small>;
}

function ReviewJob({ job, workspace, save, back }: { job: ExtractionJob; workspace: Workspace; save: Save; back: () => void }) {
  const categories = Object.values(workspace.departments).flat();
  const [original] = useState(() => job.proposal.products.map(product => ({
    include: false, name: product.name.value ?? "", category: categories.find(value => value === product.category.value) ?? "",
    variants: product.variants.map(row => ({ size: row.size.value ?? "", unit: sellingUnits.find(unit => unit === row.unit.value) ?? "",
      purchase: row.purchase.value ?? "", selling: row.selling.value ?? "" })),
  })));
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState(original);
  const dirty = JSON.stringify(products) !== JSON.stringify(original);
  type ReviewProduct = typeof products[number];

  function patch(index: number, field: Partial<ReviewProduct>) {
    setProducts(previous => previous.map((product, row) => row === index ? { ...product, ...field } : product));
  }

  async function apply() {
    if (busy || job.state !== "review") return;
    const chosen = products.filter(product => product.include);
    if (!chosen.length) return;
    setIssue(""); setBusy(true);
    try {
      const at = new Date().toISOString();
      let result = workspace;
      const ids: string[] = [];
      for (const product of chosen) {
        if (product.variants.some(row => !row.unit || (row.purchase && !validPrice(row.purchase)) || (row.selling && !validPrice(row.selling))))
          throw Error("Choose an existing unit and review the prices for every selected variant. Unknown prices may stay blank.");
        result = prepareNewProduct(result, reviewedProductToEntry({ name: product.name, category: product.category, collections: [],
          variants: product.variants.map(row => ({ ...row, unit: row.unit as SellingUnit,
            purchase: row.purchase || null, selling: row.selling || null })) }), at);
        ids.push(result.families.at(-1)!.id);
      }
      const extractionJobs = workspace.extractionJobs?.map(entry => entry.id === job.id ?
        { ...entry, state: "applied" as const, appliedAt: at, appliedFamilyIds: ids } : entry);
      await save({ ...result, extractionJobs }, `Added ${ids.length} private product draft${ids.length === 1 ? "" : "s"}.`);
    } catch (error) { setIssue((error as Error).message); }
    finally { setBusy(false); }
  }

  if (job.state === "applied") return <>
    <button type="button" className="secondary" data-dialog-back onClick={back}>Back to extraction jobs</button>
    <p role="status" className="status-message" data-tone="success">Applied {new Date(job.appliedAt!).toLocaleString()} · {job.appliedFamilyIds?.length} private product drafts</p>
  </>;
  return <form className="fields" data-dirty={dirty} data-working={busy} onSubmit={event => { event.preventDefault(); void apply(); }}>
    <button type="button" className="secondary" data-dialog-back disabled={busy} onClick={async () => { if (!dirty || await confirmAction("Discard the edited evidence review rows? The original proposal stays saved.")) back(); }}>Back to extraction jobs</button>
    <p>Check each product you approve. Unknown prices may stay blank. Added products start as private drafts. Source locators and confidence are proposal claims, not independent verification.</p>
    {products.map((product, index) => {
      const suggested = job.proposal.products[index];
      const categoriesSuggested=categorySuggestions(workspace,product.name);
      const normalized=(value:string)=>value.trim().toLowerCase().replace(/\s+/g," ");
      const duplicate=!!product.name.trim()&&workspace.families.some(f=>normalized(f.name)===normalized(product.name)&&(!product.category||f.category===product.category));
      return <fieldset className="sizebox" key={index} disabled={busy}>
        <legend>{product.name || "Unnamed product"}</legend>
        {duplicate&&<p data-tone="pending" className="status-message">Possible existing product. Review before creating another draft.</p>}
        {categoriesSuggested.length>0&&<div className="ai-suggestions"><small>Category suggestions:</small>{categoriesSuggested.map(c=><button className="secondary" type="button" key={c} onClick={()=>patch(index,{category:c})}>{c}</button>)}</div>}
        <label className="check"><input type="checkbox" checked={product.include} onChange={event => patch(index, { include: event.target.checked })} />Approve this product for draft entry</label>
        <div className="pair"><label>Product name<input maxLength={100} value={product.name} data-field-state={product.name.trim()?"filled":"missing"} placeholder="Enter product name" onChange={event => patch(index, { name: event.target.value })} /><Evidence field={suggested.name} /></label>
          <label>Category<select value={product.category} data-field-state={product.category?"filled":"missing"} onChange={event => patch(index, { category: event.target.value })}>
            <option value="">Choose category</option>{categories.map(value => <option key={value}>{value}</option>)}
          </select><Evidence field={suggested.category} /></label></div>
        <NameSuggestion name={product.name} brands={[]} apply={name=>patch(index,{name})} disabled={busy}/>
        {product.variants.map((row, position) => {
          const evidence = suggested.variants[position];
          const edit = (value: Partial<typeof row>) => patch(index, { variants: product.variants.map((item, i) => i === position ? { ...item, ...value } : item) });
          return <div className="fast-entry-row" key={position}>
            <label>Size<input maxLength={100} value={row.size} onChange={event => edit({ size: event.target.value })} /><Evidence field={evidence.size} /></label>
            <label>Unit<select value={row.unit} data-field-state={row.unit?"filled":"missing"} onChange={event => edit({ unit: event.target.value as SellingUnit })}>
              <option value="">Choose unit</option>{sellingUnits.map(unit => <option key={unit}>{unit}</option>)}
            </select><Evidence field={evidence.unit} /></label>
            <label>Purchase<input inputMode="decimal" value={row.purchase} data-field-state={!row.purchase.trim()?"optional":validPrice(row.purchase)?"filled":"invalid"} onChange={event => edit({ purchase: event.target.value })} /><Evidence field={evidence.purchase} /></label>
            <label>Selling<input inputMode="decimal" value={row.selling} data-field-state={!row.selling.trim()?"missing":validPrice(row.selling)?"filled":"invalid"} onChange={event => edit({ selling: event.target.value })} /><Evidence field={evidence.selling} /></label>
          </div>;
        })}
      </fieldset>;
    })}
    {issue && <p role="alert">{issue}</p>}
    <button className="primary" disabled={busy || !products.some(item => item.include)}>Apply reviewed product drafts</button>
  </form>;
}

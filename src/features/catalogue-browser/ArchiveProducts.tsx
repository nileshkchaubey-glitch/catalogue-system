import {useState,useRef} from "react";
import type {RefObject,FormEvent} from "react";
import type {Workspace} from "../../model";
import {recordChanges,sameValue} from "../../../shared/workspace-records.mjs";

export function ArchiveProducts({ workspace, ids, close, save, formRef, isNested }: {
  isNested?: boolean;
  formRef?: RefObject<HTMLFormElement|null>;
  workspace: Workspace;
  ids: string[];
  close: (archived: boolean) => void;
  save: (workspace: Workspace, message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const saving=useRef(false);
  const [error, setError] = useState("");
  const selection = new Set(ids);
  const products = workspace.families.filter(family => selection.has(family.id));
  const [reviewed] = useState(()=>structuredClone(products));
  const [reviewPage,setReviewPage]=useState(0);
  const reviewPageSize=30;
  const totalReviewPages=Math.max(1,Math.ceil(products.length/reviewPageSize));
  const currentReviewPage=Math.min(reviewPage,totalReviewPages-1);
  const stale=products.length!==selection.size||!sameValue(products,reviewed);
  const next={...workspace,families:workspace.families.filter(family=>!selection.has(family.id))};
  const tooLarge=!stale&&recordChanges(workspace,next).length>1000;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || saving.current || !products.length || stale || tooLarge) return;
    saving.current=true;
    setBusy(true);
    setError("");
    try {
      await save(next,
        products.length === 1 ? "Product archived." : "Products archived.");
      close(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not archive products.");
    } finally {
      saving.current=false;
      setBusy(false);
    }
  }
  return <form ref={formRef} className="fields" data-dirty="true" data-working={busy} onSubmit={submit}>
    <p>{products.length === 1 ? products[0].name : products.length+" products"} and all associated variants will be removed from the active catalogue. Restore them under Archive and restore.</p>
    <p>Prepared links and confirmed quotations retain their snapshots. Revoke prepared links under Send to prevent future opens.</p>
    <section className="archive-scope" aria-label="Products to archive"><strong>{products.length} products · {products.reduce((n,f)=>n+f.variants.length,0)} variants</strong><ul>{products.slice(currentReviewPage*reviewPageSize,(currentReviewPage+1)*reviewPageSize).map(f=><li key={f.id}>{f.name} — {f.variants.length} {f.variants.length===1?"variant":"variants"}</li>)}</ul>{totalReviewPages>1&&<div className="top-actions"><button type="button" className="secondary" disabled={busy||!currentReviewPage} onClick={()=>setReviewPage(currentReviewPage-1)}>Previous products</button><small>Page {currentReviewPage+1} of {totalReviewPages}</small><button type="button" className="secondary" disabled={busy||currentReviewPage+1>=totalReviewPages} onClick={()=>setReviewPage(currentReviewPage+1)}>Next products</button></div>}</section>
    {stale&&<p role="alert">The selection changed after opening this review. Close and review the current products again.</p>}
    {tooLarge&&<p role="alert">This archive would exceed the safe record update limit. Select a smaller batch or contact support. Nothing has been changed.</p>}
    {error && <p role="alert">{error}</p>}
    <footer>
      <button type="button" className="secondary" data-dialog-focus data-dialog-back={isNested || undefined} disabled={busy} onClick={() => close(false)}>Cancel</button>
      <button type="submit" className="primary" data-tone="danger" disabled={busy || !products.length || stale || tooLarge}>
        {busy ? "Archiving…" : products.length === 1 ? "Archive product" : "Archive products"}
      </button>
    </footer>
  </form>;
}

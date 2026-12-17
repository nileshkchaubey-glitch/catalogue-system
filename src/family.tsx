import { SizePhotoRun, type PhotoRun, type AfterSave } from "./features/product-entry/SizePhotoRun";
import { labels } from "./labels";
import { aboveMrp } from "../shared/mrp.mjs";
import { Gallery } from "./gallery";
import { PackingFields } from "./features/product-entry/PackingFields";
import { NameSuggestion } from "./features/product-entry/NameSuggestion";
import { useEntryFieldFeedback } from "./features/product-entry/field-feedback";
import { EntryPreview, VariantImage } from "./features/product-entry/EntryPreview";
import { SizePhotoControl } from "./features/product-entry/SizePhotoControl";
import { isPrivatePhoto, SavedPhotoEdit } from "./features/product-entry/SavedPhotoEdit";
import { usePendingSizePhotos } from "./features/product-entry/pending-size-photos";
import { BrandGallery } from "./features/product-entry/BrandGallery";
import { effectiveMedia } from "../shared/brands.mjs";
import { confirmAction } from "./confirm";
import { prepareFamily, updateFamilyPhotos, validSku } from "./editor";
import { duplicateVariant } from "./product-actions";
import { MoreMenu } from "./ui";
import { MobileSectionNav } from "./mobile-section-nav";
import { belowCost, belowCostMessage, markedUp, normalizeRate, validPrice } from "./pricing";
import { useImperativeHandle, useRef, useState } from "react";
import type { Ref } from "react";
import { EntryCollections } from "./features/product-entry/EntryCollections";
import { Plus, Package, Tags } from "lucide-react";
import { departmentOf, english, fullCatalog, money } from "./model";
import type { Family, Variant, Workspace } from "./model";
import { sellingUnits } from "../shared/units.mjs";
import { firstPickableCategory, legacyCategoryHint, pickableCategories } from "./features/taxonomy/master-labels";
import { needsReadyReview, readyMissing } from "../shared/ready-gate.mjs";
import { useVariantStrip } from "./features/product-entry/use-variant-strip";
import "./styles/product-workbench.css";

function newVariant(unit = "Piece"): Variant {
  return {
    id: crypto.randomUUID(),
    variant: "",
    unit,
    overridePhoto: "",
    rate: "",
    purchase: "",
    history: [],
    ready: false,
  };
}
export function FamilyForm({
  formRef,
  initial,
  workbench,
  copy,
  records,
  variantId,
  readyVariantId,
  category,
  groups: initialGroups,
  tree,
  order,
  selectedCollection,
  profileId,
  cancel,
  saveDraft, photoRun, skipProduct,
  onSave,
}: {
  formRef: Ref<HTMLFormElement>;
  initial?: Family;
  workbench: boolean;
  copy?: boolean;
  records: boolean;
  variantId?: string;
  readyVariantId?: string;
  tree: Workspace["departments"];
  order: string[];
  category: string;
  groups: string[];
  selectedCollection?: string;
  profileId: string;
  cancel: () => void;
  photoRun?: PhotoRun; skipProduct?: () => void;
  saveDraft: Ref<(after?:AfterSave) => void>;
  onSave: (f: Family, tree: Workspace["departments"], groups: string[], order: string[], after?:AfterSave) => Promise<void>;
}) {
  const [original] = useState(() => ({ family: copy ? undefined : initial, tree, groups: initialGroups }));
  const [f, set] = useState<Family>(
    () =>
      initial ?? {
        id: crypto.randomUUID(),
        name: "",
        category,
        photo: "",
        gallery: [],
        collections: selectedCollection ? [selectedCollection] : [],
        variants: [newVariant()],
      },
  );
  const [departmentOrder, updateOrder] = useState(order);
  const [departments, updateTree] = useState(tree),
    [groups, updateGroups] = useState(initialGroups);
  const [adding, add] = useState<"" | "Department" | "Category" | "Collection">(""),
    [newName, N] = useState(""),
    [firstCategory, K] = useState("");
  const [savedHere, setSavedHere] = useState(false);
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [active, select] = useState(readyVariantId ?? variantId ?? f.variants[0].id),
    [markup, setMarkup] = useState("");
  const [editingPhoto, setEditingPhoto] = useState<{ id: string; ref: string }>();
  const feedback = useEntryFieldFeedback();
  const taxonomyFeedback = useEntryFieldFeedback();
  const v = f.variants.find((x) => x.id === active) || f.variants[0];
  const [copiedVariantIds, setCopiedVariantIds] = useState<string[]>([]);
  const variantIndex = f.variants.findIndex(item => item.id === v.id);
  const strip = useVariantStrip(v.id, variantIndex);
  const copiedVariant = copy || copiedVariantIds.includes(v.id);
  const savedVariant = original.family?.variants.some(item => item.id === v.id);
  const photos = usePendingSizePhotos(profileId);
  const [panel, showPanel] = useState<"inline"|"active"|"closed">("inline");
  const sizeLabel = [v.variant.trim(), v.brand?.trim()].filter(Boolean).join(" · ") || "Size " + (variantIndex + 1);
  const pending = photos.files.get(v.id);
  const checking = photos.checks.size > 0;
  const projected = photos.project(f);
  const projectedSize = projected.variants[variantIndex];
  const media = effectiveMedia(projected, projectedSize);
  const missing = readyMissing(projected, projectedSize);
  function chooseVariant(id:string) {
    select(id);
    showPanel("active");
  }
  const department = departmentOf(departments, f.category);
  const suggestedRate = markedUp(v.purchase, markup);
  const dirty = photos.files.size > 0 || checking || departments !== original.tree || groups !== original.groups ||
    (!!adding && !!(newName || firstCategory)) ||
    JSON.stringify(f) !== JSON.stringify(original.family);


  function create() {
    taxonomyFeedback.revealAll();
    const value = newName.trim(), category = firstCategory.trim();
    const safe = (text: string) => text.length > 0 && text.length <= 100 &&
      english(text) && !["__proto__", "constructor", "prototype"].includes(text.toLowerCase());
    const exists = (items: string[], name: string) =>
      items.some((item) => item.toLowerCase() === name.toLowerCase());
    const categories = Object.values(departments).flat();
    if (!safe(value) || (adding === "Department" && !safe(category)))
      return E("Enter an English name for each field.");
    if (adding === "Department") {
      if (exists(Object.keys(departments), value) || exists(categories, category))
        return E("Department and category names must be unique.");
      updateTree({ ...departments, [value]: [category] });
      updateOrder([...departmentOrder, value]);
      set({ ...f, category });
    } else if (adding === "Category") {
      if (!department) return E("Choose a department first.");
      if (exists(categories, value)) return E("This category already exists.");
      updateTree({ ...departments, [department]: [...departments[department], value] });
      set({ ...f, category: value });
    } else if (adding === "Collection") {
      if (exists([...groups, fullCatalog], value)) return E("This collection already exists.");
      updateGroups([...groups, value]);
      set({ ...f, collections: [...f.collections, value] });
    }
    E("");
    add("");
    N("");
    K("");
  }
  function patchVariant(id: string, patch: Partial<Variant>) {
    set((old) => ({
      ...old,
      variants: old.variants.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    }));
  }
  function copySize() {
    const draft = duplicateVariant(v, f.variants);
    set({ ...f, variants: [...f.variants.slice(0, variantIndex + 1), draft, ...f.variants.slice(variantIndex + 1)] });
    setCopiedVariantIds(ids => [...ids, draft.id]);
    chooseVariant(draft.id);
  }
  function moveSize(offset: number) {
    const variants = [...f.variants];
    variants.splice(variantIndex, 1);
    variants.splice(variantIndex + offset, 0, v);
    set({ ...f, variants });
  }
  async function removeSize() {
    if (!await confirmAction(records && savedVariant
      ? "Archive this variant when you save? It will leave the active product and can be restored later. Confirmed quotations retain their original details."
      : "Remove this variant when you save? Confirmed quotations retain their original details.")) return;
    photos.clear(v.id);
    const variants = f.variants.filter(item => item.id !== v.id);
    set({ ...f, variants });
    select(variants[Math.min(variantIndex, variants.length - 1)].id);
  }
  function setSizePhoto(variantId: string, overridePhoto: string) {
    set(old => updateFamilyPhotos(old, {
      ...old, variants: old.variants.map(item => item.id === variantId ? { ...item, overridePhoto } : item),
    }));
  }
  async function removeSizePhoto(variantId: string) {
    if (!await confirmAction("Use the inherited photo for this size? A size without a photo returns to Draft.")) return;
    setSizePhoto(variantId, "");
    photos.clear(variantId);
  }
  const setBrandPhotos = (brandImages: Family["brandImages"]) => set(old => updateFamilyPhotos(old, { ...old, brandImages }));
  const saving = useRef(false);
  useImperativeHandle(saveDraft, () => after => void submit(true, after));
  async function submit(asDraft = false, after?:AfterSave) {
    if (photoRun && !photos.files.size) return E("Choose a photo first.");
    if (busy || saving.current) return;
    if (photos.checks.size) return E("Wait for the photo check to finish, then save.");
    feedback.revealAll();
    if (adding) return E("Finish adding the department, category or collection before saving.");
    if (!department) return E("Choose a department and category.");
    const wasReady = new Set(original.family?.variants.filter(item => item.ready).map(item => item.id) ?? []);
    const originalSizes = new Map(original.family?.variants.map(item => [item.id, item]));
    const next = asDraft ? {...projected, variants: projected.variants.map(item =>
      photos.files.has(item.id) || JSON.stringify(originalSizes.get(item.id)) !== JSON.stringify(item)
        ? {...item, ready:false} : item)} : projected;
    const blocked = next.variants.find(item => item.ready && !wasReady.has(item.id) && readyMissing(next, item).length > 0);
    if (blocked) { select(blocked.id); return E("Before marking " + (blocked.variant || "this size") + " Ready, add: " + readyMissing(next, blocked).join(", ") + "."); }
    const result = prepareFamily(next, original.family, new Date().toISOString());
    if ("error" in result) {
      if (!photoRun && result.variantId) select(result.variantId);
      return E(photoRun ? result.error + " Review this product in Edit product." : result.error);
    }
    E("");
    saving.current = true;
    try {
      // Keep the invoking field enabled until the decision closes so native
      // dialog focus restoration can return keyboard users to the editor.
      if (!asDraft && !await confirmAction("Save product \"" + result.family.name + "\"?")) return;
      B(true);
      // A photo-only pass must never normalize prices, history or unrelated sizes.
      const saved = photoRun ? {...f, variants:f.variants.map(item => {
        const staged = photos.files.get(item.id);
        return staged ? {...item, overridePhoto:staged.photo, ready:false} : item;
      })} : result.family;
      await photos.upload(saved);
      await onSave(saved, departments, groups, departmentOrder, after);
      photos.committed(saved);
      setSavedHere(true);
    } catch (e) {
      E((e as Error).message + (photos.files.size ? " Photos not saved. Review and retry Save." : ""));
    } finally {
      saving.current = false;
      B(false);
    }
  }
  if (photoRun && skipProduct) return <SizePhotoRun run={photoRun} family={f} variant={v} department={department}
    formRef={formRef} select={select} photos={photos} busy={busy} error={error} skip={skipProduct}
    save={()=>void submit(true,{advance:true})}/>;
  const departmentField = (
    <label>
      Department
      <select
        value={department}
        onChange={(e) =>
          set({ ...f, category: firstPickableCategory(departments, e.target.value) })
        }
      >
        {departmentOrder.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
    </label>
  );
  const collectionsField = <EntryCollections choices={groups} selected={f.collections}
    change={collections => set({ ...f, collections })} />;
  const organizationFields = <>
    <details className="fold entry-create-master">
      <summary>Add a department, category or collection</summary>
      <div className="pills">
        {(["Department", "Category", "Collection"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => {
              add(kind);
              taxonomyFeedback.reset();
              N("");
              K("");
              E("");
            }}
          >
            + {kind}
          </button>
        ))}
      </div>
    </details>
    {adding && (
      <section className="sizebox">
        <label>
          New {adding.toLowerCase()} name
          <input autoFocus maxLength={100} value={newName} {...taxonomyFeedback.field("name", newName, true)} placeholder="Enter name" onChange={(e) => N(e.target.value)} />
        </label>
        {adding === "Department" && (
          <label>
            First category
            <input maxLength={100} value={firstCategory} {...taxonomyFeedback.field("category", firstCategory, true)} placeholder="Enter category" onChange={(e) => K(e.target.value)} />
          </label>
        )}
        <div className="pills">
          <button type="button" onClick={create}>Add {adding.toLowerCase()}</button>
          <button type="button" onClick={() => add("")}>Cancel addition</button>
        </div>
      </section>
    )}
  </>;
  const saveStatus = <small className="state-pill" role="status" data-tone={busy?"action":dirty?"pending":savedHere?"success":undefined}>{busy ? "Working…" : dirty ? "Unsaved changes" : savedHere ? "Saved" : "No changes"}</small>;
  const brandPhotos = <BrandGallery key={v.brand?.trim() ? v.id : "product"} brands={f.variants.map(item => item.brand ?? "")}
          sets={f.brandImages} profileId={profileId} busy={busy} setBusy={B} change={setBrandPhotos} preferred={v.brand?.trim() || undefined} />;
  const sharedPhotos = <div className="entry-photo-stack">
    <div className="family-media" tabIndex={-1} role="group" aria-label="Shared product photos">
      <Gallery profileId={profileId} pictures={[f.photo, ...f.gallery].filter(Boolean)}
        change={([photo = "", ...gallery]) => set(old => updateFamilyPhotos(old, { ...old, photo, gallery }))}
        busy={busy} setBusy={B} heading="Shared photos" />
    </div>
    <details className="fold"><summary>Product overview</summary>
      <EntryPreview product={f} variants={f.variants} readyCount={f.variants.filter(item => item.ready).length} />
    </details>
  </div>;
  return (
    <form className="entry-workspace family-entry-workspace" ref={formRef} noValidate onSubmit={event => event.preventDefault()} data-dirty={dirty} data-working={busy}
      onKeyDown={(event) => {
        if (event.target instanceof Element && event.target.closest("dialog") !== event.currentTarget.closest("dialog")) return;
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "s") return;
        event.preventDefault();
        if (event.repeat || busy || document.querySelector("dialog[data-confirm][open]")) return;
        void submit();
      }}>
      <MobileSectionNav label="Product sections" sections={[
        { label: "Basic info", target: ".product-details" },
        { label: "Variants", target: ".family-variants" },
        ...(workbench ? [{ label: "Rate", target: ".variant-rate input" }] : []),
        { label: "Photos", target: workbench ? ".workbench-shared-photos summary" : ".family-media" },
      ]} />
      {!workbench && saveStatus}
      {copy && <p className="directory-note">Copied product and variant details. Add photos, prices, SKU and collection memberships as needed. Review readiness after the first save.</p>}
      <fieldset disabled={busy} className="fields">
        <div className="entry-top"><section className="sizebox product-details" tabIndex={-1} aria-label="Basic product information">
          <h3 className="entry-title"><Package size={18} aria-hidden="true" />Product details</h3>
          <label className="workbench-name">
            <span>Product name</span>
            <input
              maxLength={100}
              data-dialog-focus={readyVariantId || variantId ? undefined : ""}
              required {...feedback.field("name", f.name, true)} placeholder="Enter product name"
              value={f.name}
              onChange={(e) => set({ ...f, name: e.target.value })}
            />
          </label>
          <NameSuggestion name={f.name} brands={f.variants.map(v=>v.brand??"" )} apply={name=>set(old=>({...old,name}))} disabled={busy}/>
          <div className={workbench ? "workbench-category" : "pair"}>
            {!workbench && departmentField}
            <label>
              Category
              <select
                value={f.category}
                onChange={(e) => set({ ...f, category: e.target.value })}
              >
                {pickableCategories(departments, department, f.category).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              {legacyCategoryHint(departments, f.category) && <small className="mrp-warning">{legacyCategoryHint(departments, f.category)}</small>}
            </label>
          </div>
          {workbench ? <div className="workbench-organization-row">
            {collectionsField}
            <details className="fold workbench-organization">
              <summary>Department</summary>
              {departmentField}
              {organizationFields}
            </details>
          </div> : <>{collectionsField}{organizationFields}</>}
        </section>{!workbench && sharedPhotos}</div>
        <section className="sizebox family-variants" tabIndex={-1} aria-label="Product variants">
          <header>
            <h3 className="entry-title"><Tags size={18} aria-hidden="true" />{workbench ? "Sizes and pricing" : "Brands, sizes and rates"}</h3>
            <button
              className="link"
              type="button"
              onClick={() => {
                const item = newVariant(v.unit);
                set({ ...f, variants: [...f.variants, item] });
                chooseVariant(item.id);
              }}
            >
              <Plus size={15} />
              Add size
            </button>
          </header>
          {!readyVariantId && !workbench && <p className="muted">{labels.readiness.visibility}</p>}
          {f.variants.length > 1 && (
            <div className="variant-picker pills" aria-label="Choose variant to edit" {...strip}>
              {f.variants.map((item, i) => (
                <button
                  type="button"
                  aria-pressed={item.id === v.id}
                  key={item.id}
                  onClick={() => chooseVariant(item.id)}
                >
                  <VariantImage product={f} variant={item} pending={photos.files.get(item.id)?.url}/><span className="variant-picker-info"><b>{[item.brand, item.variant || "Size " + (i + 1)].filter(Boolean).join(" · ")}</b><small className="variant-picker-rate">{item.unit} · {item.rate?money(item.rate):item.askForQuote?"Ask for quote":"Rate pending"}</small>{photos.files.has(item.id) && <small className="size-pending">Not saved</small>}<small className="variant-status" data-ready={item.ready}>{item.ready?"Ready":"Draft"}</small></span>
                </button>
              ))}
            </div>
          )}
          <div className="active-variant-heading">
            <b>Editing {[v.brand,v.variant].filter(Boolean).join(" · ")||"new variant"}</b>
            <small className="variant-status" data-ready={v.ready}>{v.ready?"Ready":"Draft"}</small>
            <MoreMenu name="Variant actions" compact actions={[
              { label: "Duplicate size as draft", run: copySize },
              { label: "Move size earlier", disabled: variantIndex === 0, run: () => moveSize(-1) },
              { label: "Move size later", disabled: variantIndex >= f.variants.length - 1, run: () => moveSize(1) },
              { label: records && savedVariant ? "Archive variant" : "Remove variant",
                disabled: f.variants.length === 1, danger: true, run: () => void removeSize() },
            ]} />
          </div>
          <section className="active-variant-photo" aria-label="Selected size photo">
            <div className="size-photo-header">
              <strong>{workbench ? "Photo for " + sizeLabel : "Size photo"}</strong>
              {pending && <small className="size-pending" role="status">Not saved</small>}
              <button type="button" className="link" aria-expanded={panel !== "closed"}
                data-dialog-back={panel === "active" ? "" : undefined}
                onClick={() => showPanel(panel === "closed" ? "active" : "closed")}>
                {panel === "closed" ? "Show photo" : "Hide photo"}
              </button>
            </div>
            {panel !== "closed" && <div onFocus={() => showPanel("active")}>
              <SizePhotoControl key={v.id} product={f} variant={v} label={workbench ? sizeLabel : "selected size"} disabled={busy} browseOnly clipboard={workbench} pending={pending?.url}
                onFiles={files => {
                  if (!busy && !saving.current) {
                    E("");
                    showPanel("active");
                    void photos.stage(v.id, files[0]);
                  }
                }}
                reject={message => photos.setWarning({id:v.id,message})}
                edit={!pending && isPrivatePhoto(v.overridePhoto) ? () => setEditingPhoto({ id:v.id, ref:v.overridePhoto }) : undefined}
                remove={!pending && v.overridePhoto ? () => void removeSizePhoto(v.id) : undefined}>
                {pending && <button type="button" className="secondary" onClick={() => photos.clear(v.id)}>Undo photo</button>}
              </SizePhotoControl>
              {photos.checks.has(v.id) && <small role="status">Checking photo…</small>}
              {photos.warning?.id === v.id && <small role="alert">{photos.warning.message}</small>}
            </div>}
          </section>
          {!workbench && v.brand?.trim() && brandPhotos}
          {copiedVariant && !copy && <p className="muted">Size copied as Draft. Shared product and brand photos can still apply. Review readiness after saving.</p>}
          <div className="entry-identity">
            <label>Brand <small>Optional</small><input maxLength={100} value={v.brand??""} onChange={event=>patchVariant(v.id,{brand:event.target.value,ready:false})}/></label>
            <label>
              Size or variant
              <input
                maxLength={100}
                data-dialog-focus={variantId && !readyVariantId ? "" : undefined}
                {...feedback.field(v.id, v.variant, f.variants.length>1)}
                value={v.variant}
                placeholder={f.variants.length>1?"Enter size":"Optional for a single size"}
                onChange={(e) =>
                  patchVariant(v.id, { variant: e.target.value, ready: false })
                }
              />
            </label>
            <label>
              Selling unit
              <select
                value={v.unit}
                onChange={(e) => patchVariant(v.id, { unit: e.target.value, piecesPerUnit: undefined, ready: false })}
              >
                {sellingUnits.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="entry-price-fields">
            <label className="variant-rate">
              Selling price per {v.unit.toLowerCase()} (INR) <small>Optional</small>
              <input
                inputMode="decimal"
                data-field-state={v.rate.trim()?(validPrice(v.rate)?"filled":"invalid"):"optional"} placeholder="Rate pending"
                value={v.rate}
                onChange={(e) => patchVariant(v.id, { rate: e.target.value })}
              />
            </label>
            <label className="variant-purchase">
              Purchase price per {v.unit.toLowerCase()} (INR) <small>Internal</small>
              <input
                inputMode="decimal"
                data-field-state={v.purchase.trim()?(validPrice(v.purchase)?"filled":"invalid"):"optional"} placeholder="Optional cost"
                value={v.purchase}
                onChange={(e) => patchVariant(v.id, { purchase: e.target.value })}
              />
            </label>
          <label className="variant-mrp">MRP per {v.unit.toLowerCase()} (INR) <small>Optional; blank clears MRP</small><input inputMode="decimal" data-field-state={v.mrp?.trim()?(validPrice(v.mrp)?"filled":"invalid"):"optional"} placeholder="Optional" value={v.mrp??""} onChange={event=>patchVariant(v.id,{mrp:event.target.value})}/></label></div>
          {aboveMrp(v.rate,v.mrp)&&<p className="mrp-warning">Selling rate exceeds MRP. Review both prices.</p>}
          {belowCost(v.rate,v.purchase)&&<p className="mrp-warning">{belowCostMessage}</p>}
          <label className="check"><input type="checkbox" name="askForQuote" checked={v.askForQuote===true} onChange={e=>patchVariant(v.id,{askForQuote:e.target.checked?true:undefined})}/> Ask for quote when no rate is listed</label>
          {!!v.mrpHistory?.length&&<details className="fold"><summary>MRP history</summary>{v.mrpHistory.slice().reverse().map((event,index)=><p key={index}>{new Date(event.at).toLocaleString("en-IN")} · {event.mrp?money(event.mrp):"Cleared"}</p>)}</details>}
          <details className="fold">
            <summary>Calculate selling price</summary>
            <label>
              Markup on purchase price (%)
              <input inputMode="decimal" value={markup} onChange={(e) => setMarkup(e.target.value)} />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={!suggestedRate}
              onClick={() => patchVariant(v.id, { rate: normalizeRate(suggestedRate, v.rate) })}
            >
              {suggestedRate ? `Use ${money(suggestedRate)} as selling price` : "Use calculated selling price"}
            </button>
          </details>
          <div className="pair">
            <label>SKU <small>Optional</small><input maxLength={64} aria-invalid={!!v.sku && !validSku(v.sku)} data-field-state={!v.sku?"optional":validSku(v.sku)?"filled":"invalid"} value={v.sku ?? ""}
              onChange={event => patchVariant(v.id, { sku: event.target.value || undefined })} /></label>
            {v.unit !== "Piece" && <label>Verified pieces per {v.unit.toLowerCase()} <small>Optional</small>
              <input type="number" min={1} max={999999} step={1} value={v.piecesPerUnit ?? ""}
                onChange={event => patchVariant(v.id, { piecesPerUnit: event.target.value ? Number(event.target.value) : undefined })} />
            </label>}
          </div>
          <PackingFields key={"packing-"+v.id} value={v} onChange={next=>patchVariant(v.id,next)} label="selected variant"/>
          {readyVariantId && (
            <p className="muted" data-tone={media.photo?"pending":"missing"}>{media.photo
              ? labels.readiness.check
              : labels.readiness.photoRequired}</p>
          )}
          {!v.ready && missing.length > 0 && (
            <div className="ready-checklist" role="note" tabIndex={-1} data-dialog-focus={readyVariantId ? "" : undefined}>
              <strong>{v.variant || "This size"} needs the following before it can be marked Ready</strong>
              <ul>{missing.map(item => <li key={item}>{item}</li>)}</ul></div>
          )}
          {needsReadyReview(projected, projectedSize) && <p className="mrp-warning">Needs review: this Ready size is missing {missing.join(", ").toLowerCase()}.</p>}
          <label className="check">
            <input
              type="checkbox"
              data-dialog-focus={readyVariantId ? "" : undefined}
              checked={v.ready}
              disabled={copiedVariant || (!v.ready && missing.length > 0)}
              onChange={(e) => patchVariant(v.id, { ready: e.target.checked })}
            />
            {labels.readiness.attest}
          </label>
        </section>
        {workbench && <details className="fold workbench-shared-photos">
          <summary>Shared product photos</summary>
          {sharedPhotos}
        </details>}
        {(workbench || !v.brand?.trim()) && brandPhotos}
      </fieldset>
      {editingPhoto && <SavedPhotoEdit photo={editingPhoto.ref} profileId={profileId} close={() => setEditingPhoto(undefined)}
        stage={image => photos.stage(editingPhoto.id, new File([image], "adjusted.jpg", {type:"image/jpeg"}), true)}/>}
      <footer className="entry-savebar">
        {error && <p className="entry-save-error" role="alert">{error}</p>}
        {workbench ? saveStatus : <small>{f.variants.length} {f.variants.length===1?"variant":"variants"} · {f.variants.filter(item=>item.ready).length} ready</small>}
        <button
          type="button"
          className="secondary"
          onClick={cancel}
          disabled={busy}
        >
          Cancel
        </button>
        <button type="button" className="primary" aria-keyshortcuts="Control+s Meta+s" disabled={busy || checking} onClick={() => void submit()}>
          {busy ? "Working…" : "Save product"}
        </button>
      </footer>
    </form>
  );
}

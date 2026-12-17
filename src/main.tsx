import { nextPhotoTarget, type PhotoRun, type AfterSave } from "./features/product-entry/SizePhotoRun";
import { ProductRail } from "./features/catalogue-browser/ProductRail";
import { RecentProducts } from "./features/catalogue-browser/RecentProducts";
import { useWorkspaceHistory } from "./workspace-history";
import { applyCatalogueRules } from "../shared/catalogue-rules.mjs";
import { labels } from "./labels";
import { CUSTOMER_STATUSES } from "../shared/customer-business.mjs";
import { isCustomerArchived } from "../shared/customer-archive.mjs";
import { CustomerArchiveForm } from "./customer-actions";
import { CustomerProductHistory } from "./customer-product-history-view";
import { CustomerBuyingList } from "./customer-buying-list";
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LibraryBig,
  Table2,
  Tags,
  Users,
  Send,
  Plus,
  ChevronRight,
  Eye,
  Search,
  FolderOpen,
  LockKeyhole,
  UserPlus,
  LayoutGrid,
  List,
  ArrowLeft,
  Pencil,
  Package,
  RefreshCw,
  ShoppingBasket,
  Check,
  CircleHelp,
  Link2,
  LogOut,
  Settings2, BookOpen,
} from "lucide-react";
import {
  departmentOf,
  departmentNames,
  variantsOf,
  fullCatalog,
  empty,
  buyerLink,
} from "./model";
import type { Product, Customer, Workspace, Family } from "./model";
import { Dialog, CategoryIcon, CategoryLabel, MoreMenu, StatusLegend } from "./ui";
import { CustomerForm, RateForm } from "./forms";
import { FamilyForm } from "./family";
import { CollectionBuilder } from "./collection-builder";
import { saveCollectionOrder, deleteCollectionDraft, publishCollectionDraft, saveCollectionDraft } from "../shared/collection-order.mjs";
import { Snapshot } from "./snapshot";
import { confirmAction, chooseEntryExit, chooseProductExit } from "./confirm";
import { nextInQueue } from "./features/complete-queue";
import { SessionBoundary } from "./session";
import type { OwnerProfile } from "./session";
import { QuotationForm } from "./quotations";
import { BulkPricingForm } from "./bulk-pricing";
import { CatalogueExcelDialog } from "./catalogue-excel-dialog";
import { FastEntryForm } from "./features/product-entry/FastEntryForm";
import { recentEntryCategory } from "./features/product-entry/entry";
import { EntryPhotoPickers } from "./features/product-entry/EntryPhotoPickers";
import { PhotoFirstEntry } from "./features/product-entry/PhotoFirstEntry";
import { RateGridForm } from "./features/pricing/RateGridForm";
import { RateRegister } from "./features/pricing/RateRegister";
import { applyRecordChanges, recordChanges } from "../shared/workspace-records.mjs";
import { BuyerShares, SharedCatalogue, useBuyerShareActivity } from "./buyer-shares";
import { CustomerImport, WorkspaceTools, isLocalTool } from "./workspace-tools";
import type { WorkspaceTool } from "./workspace-tools";
import { validPrice } from "./pricing";
import { ShareProduct } from "./features/catalogue-browser/ProductAccess";
import { shareCardProducts } from "../shared/buyer-projection.mjs";
import { CatalogueBrowser } from "./features/catalogue-browser/CatalogueBrowser";
import type { CatalogueFilters } from "./features/catalogue-browser/view.mjs";
import { TaxonomyManager } from "./features/taxonomy/TaxonomyManager";
import { masterEntryStatus } from "./features/taxonomy/master-labels";
import { mrpFields } from "../shared/mrp.mjs";
import { SmartDashboard } from "./smart-dashboard";
import { usePrivateNotes } from "./use-private-notes";
import { conflictingSku } from "./editor";
import { duplicateProduct } from "./product-actions";
import { ProductMenu } from "./features/catalogue-browser/ProductActions";
import { ArchiveProducts } from "./features/catalogue-browser/ArchiveProducts";
import "./style.css";
import "./styles/tokens.css";
import "./styles/dashboard.css";
import "./styles/workspace.css";
import "./styles/photo-entry.css";
import "./styles/mobile-workspace.css";
import "./styles/rates-send.css";
import "./styles/sharing.css";
import "./styles/dialog-layout.css";
import "./styles/library.css";
import "./styles/entry-polish.css";
import "./styles/tools-polish.css";
import { setTestTools, useTestTools } from "./test-tools";
type Modal =
  | { kind: "product"; family?: Family; variantId?: string; readyVariantId?: string; drawer?: boolean; photoRun?:PhotoRun; copy?: boolean; queue?: string[]; queueTotal?: number }
  | { kind: "archive-products"; ids: string[] }
  | { kind: "collection"; current?: string; copyFrom?: string; draftId?: string; familyIds?: string[] }
  | { kind: "snapshot"; id?: string }
  | { kind: "customer"; c?: Customer }
  | { kind: "customer-history"; customerId: string }
  | { kind: "customer-buying-list"; customerId: string }
  | { kind: "customer-archive"; c: Customer; action: "archive" | "restore" }
  | { kind: "rate"; p: Product }
  | { kind: "draft"; customerId: string }
  | { kind: "bulk"; variantIds: string[]; search: string }
  | { kind: "excel"; assisted?: boolean }
  | { kind: "fast-entry"; photoFiles?: File[] }
  | { kind: "shares" }
  | { kind: "help" }
  | { kind: "tools"; initialTool?: WorkspaceTool }
  | { kind: "taxonomy" }
  | { kind: "customer-import" }
  | { kind: "rate-grid"; variantIds:string[] };
const ProductGrid = React.lazy(() => import("./features/product-grid/ProductGrid").then(m => ({default:m.ProductGrid})));
const navigation = [
  { name: "Dashboard", Icon: LayoutGrid },
  { name: labels.products, Icon: LibraryBig },
  { name: labels.rates, Icon: Tags },
  { name: labels.customers, Icon: Users },
  { name: labels.send, Icon: Send },
] as const;
// Some touch browsers omit a native click immediately after an unrelated drag.
 // Handle a stationary primary touch tap on workspace navigation itself, without
 // interfering with keyboard, mouse, screen-reader clicks or scrolling gestures.
function WorkspaceNavButton({name, Icon, active, select}: {
  name: (typeof navigation)[number]["name"];
  Icon: (typeof navigation)[number]["Icon"];
  active: boolean;
  select: () => void;
}) {
  const touch = useRef<{id:number;x:number;y:number;valid:boolean}|null>(null);
  const consumeTouchClick = useRef(false);
  return <button type="button" aria-current={active?"page":undefined} className={active?"active":""}
    onPointerDown={event=>{
      consumeTouchClick.current=false;
      touch.current=event.pointerType==="touch"&&event.isPrimary&&event.button===0
        ? {id:event.pointerId,x:event.clientX,y:event.clientY,valid:true}:null;
    }}
    onPointerMove={event=>{
      const start=touch.current;
      if(start?.id===event.pointerId&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>10)start.valid=false;
    }}
    onPointerCancel={()=>{touch.current=null;consumeTouchClick.current=false}}
    onPointerUp={event=>{
      const start=touch.current;
      touch.current=null;
      if(event.pointerType!=="touch"||start?.id!==event.pointerId)return;
      consumeTouchClick.current=true;
      const rect=event.currentTarget.getBoundingClientRect();
      if(start.valid&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<=10&&
        event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom)select();
    }}
    onClick={event=>{
      const native=event.nativeEvent as PointerEvent;
      const duplicate=consumeTouchClick.current&&event.detail>0&&
        (native.pointerType==="touch"||!native.pointerType);
      consumeTouchClick.current=false;
      if(!duplicate)select();
    }}>
    <Icon size={19}/>{name}
  </button>;
}
function quantity(count: number, single: string, plural = single + "s") {
  return count + " " + (count === 1 ? single : plural);
}
function Notice({ children }: { children: React.ReactNode }) {
  return <div className="notice">{children}</div>;
}
function SearchBox({
  value,
  set,
  placeholder,
  inputRef,
}: {
  value: string;
  set: (s: string) => void;
  placeholder: string;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div className="search">
      <Search size={16} />
      <input
        ref={inputRef}
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
function App({ profile, signOut, checkSession }: {
  profile: OwnerProfile;
  signOut: () => Promise<void>;
  checkSession: () => Promise<void>;
}) {
  const [tab, T] = useState<(typeof navigation)[number]["name"]>(labels.products),
    [filter, F] = useState(""),
    [query, Q] = useState(""),
    [listMode, M] = useState(false),
    [modal, D] = useState<Modal | null>(null);
  const privateNotes = usePrivateNotes(profile.id, checkSession, tab === "Dashboard");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [browseMode, setBrowseMode] = useState<"products" | "collections" | "departments">("products");
  const [browseFilters, setBrowseFilters] = useState<CatalogueFilters>({});
  const [productView, setProductView] = useState<"board" | "grid" | "list">("list");
  const [shareGroup,setShareGroup]=useState("");
  const [shareCustomer,setShareCustomer]=useState("");
  const [customerStatusFilter,setCustomerStatusFilter]=useState("");
  const [data, S] = useState<Workspace>(empty),
    [revision, R] = useState(""),
    [issue, E] = useState(""),
    [status, A] = useState(""),
    [selected, C] = useState("");
  const [scope, setScope] = useState<"department" | "category" | "collection">(
    "department",
  );
  useWorkspaceHistory(JSON.stringify([tab, browseMode, filter]),
    { tab, browseMode, filter, query, scope, browseFilters, listMode, productView, selected, customerStatusFilter },
    view => {
      T(view.tab);
      setBrowseMode(view.browseMode);
      F(view.filter);
      Q(view.query);
      setScope(view.scope);
      setBrowseFilters(view.browseFilters);
      M(view.listMode);
      setProductView(view.productView);
      C(view.selected);
      setCustomerStatusFilter(view.customerStatusFilter);
      setShareCustomer("");
      setShareGroup("");
    });
  const allGroups = [fullCatalog, ...data.collections];
  const { departments } = data;
  const orderedDepartments = departmentNames(departments, data.departmentOrder);
  const [lastAddedId, setLastAddedId] = useState("");
  const productForm = useRef<HTMLFormElement>(null);
  const saveProductDraft = useRef<(after?:AfterSave) => void>(null);
  const directorySearch = useRef<HTMLInputElement>(null);
  function clearSearch() {
    Q("");
    setCustomerStatusFilter("");
    directorySearch.current?.focus();
  }
  const products = useMemo(() => data.families.flatMap(variantsOf), [data.families]);
  const version = useRef("");
  const recordTransport = useRef(false);
  const formRevision = useRef("");
  const writes = useRef(false);
  const generation = useRef(0);
  const [showGuide, setShowGuide] = useState(false);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const restoreArchiveFocus = useRef(false);
  useLayoutEffect(() => {
    if (!modal && restoreArchiveFocus.current) {
      restoreArchiveFocus.current = false;
      workspaceHeading.current?.focus({ preventScroll: true });
    }
  }, [modal]);
  const focusFolderHeading = useRef(false);
  const guideToggle = useRef<HTMLButtonElement>(null);
  const restoreGuideFocus = useRef(false);
  useLayoutEffect(() => {
    if (restoreGuideFocus.current) {
      restoreGuideFocus.current = false;
      (guideToggle.current ?? document.querySelector<HTMLButtonElement>(".heading-actions .more-menu > button"))?.focus();
    }
  }, [showGuide]);
  useLayoutEffect(() => {
    if (tab === labels.send || focusFolderHeading.current) {
      focusFolderHeading.current = false;
      workspaceHeading.current?.focus({ preventScroll: true });
    }
  }, [tab, filter, scope]);
  const shareActivity = useBuyerShareActivity(
    profile.id, !!revision && recordTransport.current, tab === labels.send || modal?.kind === "shares",
  );
  async function refresh() {
    if (writes.current) return;
    const ticket = ++generation.current;
    try {
      const r = await fetch("/api/workspace", {
        cache: "no-store",
        headers: { "X-Owner-Profile": profile.id },
      });
      if (r.status === 401 || r.status === 403) {
        await checkSession();
        throw Error();
      }
      if (!r.ok) throw Error();
      const next = await r.json();
      if (ticket !== generation.current || writes.current) return;
      version.current = r.headers.get("X-Revision") || "";
      recordTransport.current = r.headers.get("X-Workspace-Transport") === "records";
      R(version.current);
      S(next);
      E("");
    } catch {
      if (ticket === generation.current)
        E("Could not load the workspace. Check your connection and refresh.");
    }
  }
  useEffect(() => {
    void refresh();
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    const timer = setInterval(focus, 20000);
    return () => {
      window.removeEventListener("focus", focus);
      clearInterval(timer);
    };
  }, [profile.id, checkSession]);
  useEffect(() => {
    if (status) {
      const id = setTimeout(() => A(""), 3800);
      return () => clearTimeout(id);
    }
  }, [status]);
  function open(m: Modal) {
    formRevision.current = version.current;
    D(m);
  }
  function quickEdit(family: Family, variantId?: string) {
    open({ kind: "product", family, variantId, drawer: true });
  }
  function openPhotoRun(families: Family[], run: PhotoRun) {
    const next = nextPhotoTarget(families, run);
    if (!next) { D(null); A("Photo session finished. Skipped sizes stay in Missing photos."); return; }
    open({kind:"product", family:next.family, variantId:next.variantId, photoRun:next.run});
  }
  // Complete one by one: open the next incomplete product, or close when the queue is done.
  function openQueued(families: Family[], queue: string[], total: number) {
    const next = nextInQueue(families, queue);
    if (!next) { D(null); A("All products in this list are done or skipped."); return; }
    open({ kind: "product", family: next.family, drawer: true, queue: next.rest, queueTotal: total });
  }
  const productActions = {
    duplicate: (family: Family) => open({ kind: "product", family: duplicateProduct(family, data.families), copy: true, drawer: true }),
    archive: recordTransport.current ? (ids: string[]) => open({ kind: "archive-products", ids }) : undefined,
  };
  const closePending=useRef(false);
  const editorDialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if (!modal) return;
    const protect = (event: BeforeUnloadEvent) => {
      if (writes.current || editorDialog.current?.querySelector('[data-dirty="true"], [data-working="true"]')) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  },[modal]);
  async function closeDialog(reason:"close"|"escape"="close", destination?: { family: Family; variantId?: string } | "new") {
    const dlg = editorDialog.current;
    if (!dlg?.open || writes.current || closePending.current || dlg.querySelector('[data-working="true"], dialog[open]') || document.querySelector("dialog[data-confirm][open]")) return;
    if (reason === "escape") {
      const back = Array.from(dlg.querySelectorAll<HTMLButtonElement>("button[data-dialog-back]:enabled"))
        .reverse().find(button => button.closest("dialog") === dlg && button.getClientRects().length > 0 &&
          getComputedStyle(button).visibility === "visible");
      if (back) {
        back.click();
        requestAnimationFrame(() => {
          if (!dlg.open || document.querySelector("dialog[data-confirm][open]") ||
            (dlg.contains(document.activeElement) && document.activeElement !== dlg)) return;
          const next = Array.from(dlg.querySelectorAll<HTMLButtonElement>("button[data-dialog-back]:enabled")).reverse()
            .find(button => button.getClientRects().length > 0 && getComputedStyle(button).visibility === "visible");
          (next ?? dlg.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]'))?.focus({preventScroll:true});
        });
        return;
      }
    }
    const dirty = !!dlg.querySelector('[data-dirty="true"]');
    closePending.current=true;
    try {
      if (dirty && modal?.kind === "product") {
        const choice = await chooseProductExit();
        if (choice === "save") {
          saveProductDraft.current?.(destination === "new" ? { add: true } : destination
            ? { edit: destination.family.id, variantId: destination.variantId } : undefined);
          return;
        }
        if (choice !== "discard") return;
      } else if(dirty && modal?.kind==="fast-entry" && modal.photoFiles){
        if(!await confirmAction("This browser could not store the latest photo entry changes. Close and lose those unsaved changes?"))return;
      }else if(dirty&&modal?.kind==="fast-entry"){
        const choice=await chooseEntryExit();
        if(choice==="keep"){dlg?.querySelector<HTMLButtonElement>("button[data-keep-entry]:enabled")?.click();return;}
        if(choice!=="discard")return;
      }else if(dirty&&!await confirmAction(modal?.kind==="draft"?"Discard the unsaved quotation changes?":modal?.kind==="customer"?"Discard the unsaved customer changes?":"Discard unsaved changes?"))return;
      if (destination === "new") open({ kind: "fast-entry" });
      else if (destination) quickEdit(destination.family, destination.variantId);
      else D(null);
    }finally{closePending.current=false;}
  }
  const selectedTool = modal?.kind === "tools" && (recordTransport.current || isLocalTool(modal.initialTool))
    ? modal.initialTool ?? "Catalogue health" : "Catalogue health";
  async function save(next: Workspace, msg: string, intent?: "rates") {
    if (!intent) next = applyCatalogueRules(data, next);
    if (writes.current) throw Error("A save is already in progress.");
    if (formRevision.current !== version.current)
      throw Error(
        "The workspace changed. Close this form and reopen it to review the latest data.",
      );
    writes.current = true;
    generation.current++;
    try {
      const records = recordTransport.current;
      const r = await fetch("/api/workspace", {
        method: records ? "PATCH" : "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-Owner-Profile": profile.id,
          "X-Revision": formRevision.current,
        },
        body: JSON.stringify(records ? { changes: recordChanges(data, next), intent } : next),
      });
      const result = await r.json();
      if (r.status === 401 || r.status === 403) await checkSession();
      if (!r.ok) throw Error(result.error || "Could not save changes.");
      S(records ? applyRecordChanges(data, result.changes) : result.workspace);
      version.current = result.revision;
      formRevision.current = result.revision;
      R(result.revision);
      const entrySave = modal?.kind === "product" || modal?.kind === "fast-entry";
      const existing = new Set(data.families.map(family => family.id));
      const added = entrySave ? next.families.filter(family => !existing.has(family.id)) : [];
      if (added.length) setLastAddedId(added[added.length - 1].id);
      A(added.length === 1 ? "Product saved: " + added[0].name : msg);
    } finally {
      writes.current = false;
    }
  }
  const saveRates = (next: Workspace, msg: string) => save(next, msg, "rates");
  async function leaveSend(next: () => void) {
    if (tab === labels.send) {
      if (document.querySelector('.send-page [data-working="true"]')) return;
      if (document.querySelector('.buyer-contact-settings[data-dirty="true"]') &&
          !await confirmAction("Discard unsaved buyer contact changes?")) return;
    }
    next();
  }
  const navigate = (t: (typeof navigation)[number]["name"]) => {
    T(t);
    Q("");
    F("");
    setBrowseMode("products");
    setBrowseFilters({});
    setProductView("list");
    setShareGroup("");
    setShareCustomer("");
    window.scrollTo(0, 0);
  };
  const viewFilter = (v: string, kind: typeof scope = "collection") => {
    setScope(kind);
    T(labels.products);
    if (kind === "collection") {
      setBrowseMode("products");
      setBrowseFilters({collection:v});
      F("");
      Q("");
      window.scrollTo(0, 0);
      return;
    }
    setBrowseMode("departments");
    focusFolderHeading.current = filter !== v || scope !== kind || tab !== labels.products;
    F(v);
    Q("");
    window.scrollTo(0, 0);
  };
  const activeCustomers = data.customers.filter(c => !isCustomerArchived(c));
  const archivedCustomers = data.customers.filter(isCustomerArchived);
  const chosen = activeCustomers.find(c => c.id === selected);
  function choose(c?: Customer) {
    C(c?.id || "");
  }
  function draft(c: Customer) {
    open({ kind: "draft", customerId: c.id });
  }
  const productDepartment = (category: string) => departmentOf(departments, category);
  const search = query.trim();
  const searchTerm = search.toLowerCase();
  const matches = (s: string) => s.toLowerCase().includes(searchTerm);
  const isLibrary = tab === labels.products && !filter;
  const visualProducts = tab === labels.products && browseMode !== "departments";
  const browseCategory = browseFilters.category && productDepartment(browseFilters.category) ? browseFilters.category :
    browseFilters.department ? departments[browseFilters.department]?.[0] : undefined;
  const scopedEntryCategory = visualProducts && browseCategory ? browseCategory :
    scope === "category" && productDepartment(filter) ? filter :
      scope === "department" ? departments[filter]?.[0] : undefined;
  const entryCategory = scopedEntryCategory || departments[orderedDepartments[0]]?.[0] || "";
  const fastEntryCategory = modal?.kind === "fast-entry"
    ? scopedEntryCategory || recentEntryCategory(data, profile.id) || entryCategory
    : entryCategory;
  const entryCollection = visualProducts && browseFilters.collection && data.collections.includes(browseFilters.collection) ? browseFilters.collection :
    scope === "collection" && data.collections.includes(filter) ? filter : undefined;
  const isDepartment = tab === labels.products && scope === "department" && !!filter;
  const filtered = tab === labels.products && !visualProducts ? products.filter(
    (p) =>
      (!filter ||
        (scope === "collection"
          ? p.collections.includes(filter)
          : scope === "department"
            ? productDepartment(p.category) === filter
            : p.category === filter)) &&
      matches(
        [p.name, p.brand, p.variant, p.category, p.sku, productDepartment(p.category)].join(" "),
      ),
  ) : [];
  const departmentCards = useMemo(() => new Set(visualProducts || tab !== labels.products ? [] : shareCardProducts(data).map(p => p.id)), [data, visualProducts, tab]);
  const familyById = useMemo(() => new Map(data.families.map(family => [family.id, family])), [data.families]);
  const displayedFamilies = new Set<string>();
  const displayProducts = filtered.filter(p => {
    if (displayedFamilies.has(p.familyId)) return false;
    displayedFamilies.add(p.familyId);
    return true;
  });
  const folderNames = isLibrary
    ? orderedDepartments
    : isDepartment
      ? departments[filter] ?? []
      : [];
  const folders = folderNames.filter(
    (key) =>
      matches(key) ||
      (isLibrary && departments[key].some((cat) => matches(cat))),
  );
  const viewingArchived = customerStatusFilter === "Archived";
  const directoryCustomers = viewingArchived ? archivedCustomers : activeCustomers;
  const visibleCustomers = directoryCustomers.filter(customer =>
    (viewingArchived || !customerStatusFilter || (customer.customerStatus || "Not classified") === customerStatusFilter) &&
    matches([customer.name, customer.phone, customer.city, customer.area, customer.businessType, customer.customerStatus].filter(Boolean).join(" ")));
  const hasProduct = data.families.some(family => family.id && family.name.trim() && family.variants.some(variant => variant.id));
  const steps = [
    { title: labels.guide.product, action: labels.guide.addFirstProduct, done: hasProduct,
      run: () => open({ kind: "fast-entry" }) },
    { title: labels.guide.rate, action: labels.guide.setRate, done: products.some(product => product.id && !!product.rate && validPrice(product.rate)),
      disabled: !products.length, run: () => open({ kind: "rate-grid", variantIds: products.map(product => product.id) }) },
    { title: labels.guide.customer, action: labels.addCustomer, done: activeCustomers.some(customer =>
      customer.id && customer.name.trim() && /^\d{8,15}$/.test(customer.phone)),
      run: () => open({ kind: "customer" }) },
    { title: labels.guide.link, action: labels.shares.prepare, done: shareActivity.hasPrepared,
      disabled: shareActivity.state === "unsupported", run: () => navigate(labels.send),
      detail: shareActivity.state === "pending" ? labels.shares.checking :
        shareActivity.state === "unavailable" ? labels.shares.unavailable :
        shareActivity.state === "unsupported" ? labels.shares.unsupported : undefined },
  ];
  const completedSteps = steps.filter(step => step.done).length;
  const guideComplete = completedSteps === steps.length;
  const nextStep = steps.find(step => !step.done && !step.disabled);
  function toggleGuide() {
    restoreGuideFocus.current = true;
    setShowGuide(visible => !visible);
  }

  const noProducts = !!revision && !hasProduct;
  const readyVariants = products.filter(product => product.ready).length;
  function emptyPanel(text: string, btn: string, action: () => void, Icon = FolderOpen) {
    return (
      <div className="empty">
        <Icon size={32} aria-hidden="true" />
        <p>{text}</p>
        <button className="secondary" onClick={action}>{btn}</button>
      </div>
    );
  }
  const latestAdditions = !!revision && data.families.length > 0 && (
    <RecentProducts families={data.families} lastAddedId={lastAddedId} edit={quickEdit} />
  );
  const catalogueTools = isLibrary && browseMode !== "collections" && !!revision && (
    <div className="catalogue-utilities" aria-label="Product shortcuts">
      {latestAdditions}
      <button type="button" className="secondary" onClick={()=>setSheetOpen(true)}><Table2 size={16} aria-hidden="true"/>Product sheet</button>
      <button type="button" className="secondary" onClick={() => open({kind:"collection"})}><BookOpen size={16} aria-hidden="true"/>Catalogue builder</button>
    </div>
  );
  const productMenu = [
    { group: "Import", label: labels.catalogueExcel, disabled: !revision, run: () => open({kind:"excel"}) },
    { label: "AI-assisted import", disabled: !revision, run: () => open({kind:"excel",assisted:true}) },
    { group: "Photos", label: "Resume photo entry", disabled: !revision, run: () => open({kind:"fast-entry",photoFiles:[]}) },
    ...(recordTransport.current ? [{label:"Add photos", run:()=>open({kind:"tools",initialTool:"Image manager"})}] : []),
    { group: "Catalogue", label: "Review catalogue", disabled: !products.length, run: () => open({kind:"tools",initialTool:"Catalogue health"}) },
    ...(recordTransport.current ? [
      {label:"Share catalogue", disabled:!readyVariants, run:()=>navigate(labels.send)},
      {label:"Archive and restore", run:()=>open({kind:"tools",initialTool:"Archive and restore"})},
    ] : []),
    ...(isLibrary && browseMode==="products" && !showGuide && !noProducts && revision ? [{label:labels.guide.show,run:toggleGuide}] : []),
    { group:"Advanced", label: labels.tools, disabled: !revision, run: () => open({kind:"tools"}) },
    { label: labels.addProduct, disabled: !revision, run: () => open({kind:"product"}) },
  ];
  const setupGuide = isLibrary && browseMode === "products" && !!revision && (!guideComplete || showGuide) && (
        <section className="panel start-guide" aria-labelledby="guide-title">
          <div className="guide-header">
            <h2 id="guide-title">{labels.guide.title}</h2>
            <small className="guide-progress">{completedSteps} of {steps.length} complete</small>
            {showGuide && <button ref={guideToggle} className="link" onClick={toggleGuide}>{labels.guide.hide}</button>}
          </div>
          <ol>
            {steps.map((step, index) => (
              <li key={step.title} data-complete={!!step.done} data-next={step === nextStep}>
                <span className="guide-marker" aria-hidden="true">
                  {step.done ? <Check size={16} /> : index + 1}
                </span>
                <div>
                  <b>{step.title}</b>
                  {step.done ? <small>{labels.guide.complete}</small> : step.detail && <small role="status">{step.detail}</small>}
                </div>
                {!step.done && <button className="secondary" disabled={step.disabled} onClick={step.run}>{step.action}</button>}
              </li>
            ))}
          </ol>
        </section>
  );
  const workbench = modal?.kind==="product" && modal.drawer && !modal.queue && !modal.copy && !modal.readyVariantId && modal.family;
  if (sheetOpen) return <React.Suspense fallback={<p role="status">Opening product sheet…</p>}>
    <ProductGrid workspace={data} revision={revision} records={recordTransport.current} profileId={profile.id}
      leave={restore=>{setSheetOpen(false);if(restore)open({kind:"tools",initialTool:"Archive and restore"})}}
      save={(next,msg,expected)=>{
        formRevision.current=expected;
        return save(next,msg);
      }}/>
  </React.Suspense>;
  return (
    <div className="shell">
      <a href="#workspace-content" className="workspace-skip">Skip to content</a>
      <aside className="rail">
        <div className="brand">
          <img src="/logo.png" alt="XL Traders" />
          <b>Catalogue Studio</b>
        </div>
        <span className="rail-label">WORKSPACE</span>
        <nav aria-label="Workspace">
          {navigation.map(({ name, Icon }) => (
            <WorkspaceNavButton key={name} name={name} Icon={Icon} active={tab===name} select={()=>{ if (tab !== name || tab !== labels.send) void leaveSend(() => navigate(name)); }}/>
          ))}
        </nav>
        <div className="rail-foot">
          <span className="private-icon">
            <LockKeyhole size={17} />
          </span>
          <div>
            <b>{labels.privateWorkspace}</b>
            <small>{profile.business_name}</small>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="top">
          <div className="workspace-mobile-brand"><img src="/logo.png" alt="XL Traders" /><b>Catalogue Studio</b></div>
          <span className="workspace-breadcrumb">
            Workspace <ChevronRight size={14} /> <b>{tab}</b>
          </span>
          <div className="top-actions">
            <a className="secondary" href={buyerLink("Full catalog")} title="Buyer preview">
              <Eye size={17} aria-hidden="true" /> <span className="workspace-action-label">Buyer preview</span>
            </a>
            {revision && recordTransport.current && <button className="secondary" title={labels.shareLinks} onClick={() => {
              if (tab === labels.send) document.getElementById("send-link-activity")?.focus();
              else open({ kind: "shares" });
            }}>
              <Link2 size={17} aria-hidden="true" /> <span className="workspace-action-label">{labels.shareLinks}</span>
            </button>}
            <button type="button" className="secondary" title={labels.help.title} onClick={() => open({ kind: "help" })}>
              <CircleHelp size={17} aria-hidden="true" /> <span className="workspace-action-label">{labels.help.title}</span>
            </button>
            <button type="button" className="secondary" title="Sign out" onClick={async () => {
              if (document.querySelector('.send-page [data-working="true"]')) return;
              const dirty = privateNotes.dirty || document.querySelector('.buyer-contact-settings[data-dirty="true"]');
              if (await confirmAction(dirty ? "Discard unsaved changes and sign out?" : "Sign out of Catalogue Studio?")) await signOut();
            }}><LogOut size={17} aria-hidden="true" /> <span className="workspace-action-label">Sign out</span></button>
          </div>
        </header>
        {tab === "Dashboard" ? <SmartDashboard recent={latestAdditions} workspace={data} ownerId={profile.id} noteSync={privateNotes} loaded={!!revision} records={recordTransport.current}
          issue={issue} refresh={()=>void refresh()} newProduct={()=>open({kind:"fast-entry"})}
          photoEntry={files => open({ kind: "fast-entry", photoFiles: files })}
          importProducts={()=>open({kind:"excel"})} aiImport={()=>open({kind:"excel",assisted:true})} evidence={()=>open({kind:"tools",initialTool:"Extraction review"})}
          photos={()=>open({kind:"tools",initialTool:"Image manager"})} review={()=>open({kind:"tools",initialTool:"Catalogue health"})}
          rates={ids=>open({kind:"rate-grid",variantIds:ids})} edit={quickEdit} productActions={productActions}
          complete={ids=>openQueued(data.families,ids,ids.length)}
          board={()=>{navigate(labels.products);setProductView("board")}} products={()=>navigate(labels.products)} collections={()=>{navigate(labels.products);setBrowseMode("collections")}} customers={()=>navigate(labels.customers)} share={()=>navigate(labels.send)} builder={()=>open({kind:"collection"})}/>
        : tab === labels.send ? (
          <main className="send-page" id="workspace-content" tabIndex={-1}>
            <div className="heading">
              <div>
                <h1 ref={workspaceHeading} tabIndex={-1}>{labels.send}</h1>
                <p>Share a catalogue or quotation.</p>
              </div>
            </div>
            <div className="send-panel">
              {status && !status.startsWith("Product saved: ") &&
                <p className="status-message send-save-status" role="status" data-tone="success">{status}</p>}
              {revision && recordTransport.current
                ? <BuyerShares workspace={data} revision={revision} businessName={profile.business_name} profileId={profile.id} activity={shareActivity} initialCollection={shareGroup} initialCustomer={shareCustomer}
                  saveContact={contact => { formRevision.current = version.current; return save({ ...data, buyerContact: contact }, "Buyer page contact saved."); }}
                  openList={(issue, collection) => void leaveSend(() => { navigate(labels.products); setBrowseFilters({ issue, collection: collection === fullCatalog ? "" : collection }); })} edit={quickEdit} inline />
                : <p role="status">{issue || (revision ? labels.shares.workspaceUnsupported : labels.shares.workspaceLoading)}</p>}
            </div>
          </main>
        ) : tab === labels.rates ? <RateRegister workspace={data} products={products} families={familyById} departments={departments}
          loaded={!!revision} issue={issue} headingRef={workspaceHeading} refresh={() => void refresh()} newProduct={() => open({ kind: "fast-entry" })}
          editRate={p => open({ kind: "rate", p })} editProduct={quickEdit} snapshot={id => open({ kind: "snapshot", id })}
          reviewRates={variantIds => open({ kind: "rate-grid", variantIds })}
          applyMarkup={(variantIds, scope) => open({ kind: "bulk", variantIds, search: scope })}
          productActions={productActions} />
        : <main className={tab === labels.customers ? "workspace-page customer-directory" : "workspace-page product-library"} id="workspace-content" tabIndex={-1}>
          <div className="heading">
            <div>
              {filter && tab === labels.products && (
                <button
                  className="back"
                  onClick={() => history.back()}
                >
                  <ArrowLeft size={14} />{" "}
                  {scope === "category"
                    ? productDepartment(filter) || "Departments"
                    : "Departments"}
                </button>
              )}
              <h1 ref={workspaceHeading} tabIndex={-1}>
                {tab === labels.products
                  ? filter || (browseMode === "collections" ? "Collections" : browseMode === "departments" ? "Departments" : "Products")
                  : "Customers"}
              </h1>
              {isLibrary && revision && <small className="library-total">
                {browseMode === "products" ? quantity(data.families.length,"product")+" · "+quantity(products.length,"size")
                  : browseMode === "collections" ? "Group products for your buyers" : "Browse products by category"}
              </small>}
            </div>
            {filter && scope === "collection" && tab === labels.products && (
              <button
                className="secondary"
                onClick={() => open({ kind: "collection", current: filter })}
              >
                Manage products
              </button>
            )}
            <div className="heading-actions">
              <button className="primary" disabled={!revision}
                onClick={() => open(tab === labels.customers ? { kind: "customer" } : { kind: "fast-entry" })}>
                <Plus size={18} aria-hidden="true" />
                {tab === labels.customers ? labels.addCustomer : labels.newProduct}
              </button>
              {tab === labels.products && <EntryPhotoPickers clipboard disabled={!revision} onFiles={files => open({ kind: "fast-entry", photoFiles: files })}/>}
              <MoreMenu actions={tab === labels.customers ? [{
                label: labels.importCustomers, disabled: !revision, run: () => open({ kind: "customer-import" }),
              }] : productMenu} />

            </div>
          </div>
          {issue && (
            <Notice>
              {issue}{" "}
              <button className="link" onClick={() => void refresh()}>
                Refresh
              </button>
            </Notice>
          )}
          {tab === labels.products && <div className="catalogue-navigation">
          <nav className="catalogue-switch" aria-label="Catalogue sections">
            {(["products","collections","departments"] as const).map(mode => <button key={mode} type="button" aria-pressed={browseMode === mode} onClick={() => {
              setBrowseMode(mode); setBrowseFilters({}); F(""); Q("");
            }}>{mode === "products" ? "Products" : mode === "collections" ? "Collections" : "Departments"}</button>)}
            <button type="button" className="taxonomy-launch" title="Manage organization" disabled={!revision} onClick={()=>open({kind:"taxonomy"})}>
              <Settings2 size={16} aria-hidden="true" /> <span className="workspace-action-label">Manage organization</span>
            </button>
          </nav>
          {catalogueTools}
          </div>}
          {(noProducts || showGuide) && setupGuide}
          {visualProducts && <CatalogueBrowser addPhotos={targets=>openPhotoRun(data.families,{targets,total:targets.length})} snapshot={id=>open({kind:"snapshot",id})} workspace={data} loaded={!!revision} view={productView} setView={setProductView} mode={browseMode === "collections" ? "collections" : "products"}
            filters={browseFilters} changeFilters={setBrowseFilters} query={query} setQuery={Q} searchRef={directorySearch}
            edit={quickEdit} productActions={productActions}
            review={(family,readyVariantId) => open({kind:"product",family,readyVariantId,drawer:true})}
            bulkRates={ids=>open({kind:"rate-grid",variantIds:ids})}
            rates={family => open({kind:"rate-grid",variantIds:family.variants.map(v=>v.id)})}
            newProduct={() => open({kind:"fast-entry"})} createCollection={familyIds => open({kind:"collection",familyIds})}
            manageCollection={name => open({kind:"collection",current:name})}
            duplicateCollection={name=>open({kind:"collection",copyFrom:name})}
            editCollectionDraft={draftId=>open({kind:"collection",draftId})}
            openCollection={name => {setBrowseMode("products"); setBrowseFilters({collection:name}); Q("");}} />
          }
          {!noProducts && !showGuide && setupGuide}
          {!visualProducts && <div className={isLibrary ? "department-workspace" : "onecol"}>
            <section className="panel directory">
              <header className="panelhead">
                <div>
                  <h2>
                    {tab === labels.products
                      ? search ? "Search results" : isLibrary ? "Departments" : isDepartment ? "Categories" : "Products"
                          : "Customer directory"}
                  </h2>
                  <small>
                    {tab === labels.customers
                      ? (search || customerStatusFilter) ? `${visibleCustomers.length} of ${directoryCustomers.length} contacts` : quantity(directoryCustomers.length, "contact")
                      : search
                          ? `${quantity(folders.length, "folder")} · ${quantity(displayProducts.length, "product")}`
                          : isLibrary || isDepartment
                            ? `${quantity(folders.length, isLibrary ? "department" : "category", isLibrary ? "departments" : "categories")} · ${quantity(isLibrary ? data.families.length : displayProducts.length, "product")}`
                            : quantity(displayProducts.length, "product")}
                  </small>
                </div>
                {isLibrary && (!search || folders.length > 0) && (
                  <div className="toggle">
                    <button
                      aria-label="Row view"
                      aria-pressed={!listMode}
                      className={!listMode ? "on" : ""}
                      onClick={() => M(false)}
                    >
                      <List size={17} />
                    </button>
                    <button
                      aria-label="Grid view"
                      aria-pressed={listMode}
                      className={listMode ? "on" : ""}
                      onClick={() => M(true)}
                    >
                      <LayoutGrid size={16} />
                    </button>
                  </div>
                )}
              </header>
              {isLibrary && noProducts && emptyPanel(
                labels.empty.products,
                labels.empty.addProduct, () => open({ kind: "fast-entry" }), Package,
              )}
              <div className="searchpad">
                <SearchBox
                  value={query}
                  inputRef={directorySearch}
                  set={Q}
                  placeholder={
                    tab === labels.customers
                      ? "Search name, phone, city, area or type"
                      : isLibrary
                        ? "Find a category or product"
                        : isDepartment ? "Find a category or product" : "Search products"
                  }
                />
              </div>
              {tab === labels.products && displayProducts.length > 0 &&
                (!isLibrary && !isDepartment || search) && displayProducts.some(p =>
                  familyById.get(p.familyId)?.variants.some(variant => !variant.ready)) &&
                <p className="directory-note">{labels.readiness.visibility}</p>}
              {folders.length > 0 && (
                <>
                  {search && <h3 className="result-heading">Matching folders</h3>}
                  <div className={"folders " + (listMode ? "grid" : "")}>
                    {folders.map((c) => (
                      <button
                        className="folder"
                        key={c}
                        onClick={() =>
                          viewFilter(c, isLibrary ? "department" : "category")
                        }
                      >
                        <CategoryIcon
                          category={isLibrary ? departments[c][0] : c}
                        />
                        <div className="grow">
                          <b><CategoryLabel category={c} departments={departments}/></b>
                          {isDepartment && masterEntryStatus(departments, "category", c) && <small>Legacy</small>}
                        </div>
                        <small>
                          {isLibrary
                            ? quantity(departments[c].length, "category", "categories")
                            : quantity(data.families.filter(f => f.category === c).length, "product")}
                        </small>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </div>
                </>
              )}
              {tab !== labels.customers &&
                ((!isLibrary && !isDepartment) || search) && (
                  <div className="rows">
                    {search && displayProducts.length > 0 && tab === labels.products &&
                      <h3 className="result-heading">Matching products</h3>}
                    {displayProducts.map(p => {
                      const family = familyById.get(p.familyId)!;
                      const draftSize = family.variants.find(variant => !variant.ready);
                      const hasReadySize = family.variants.some(variant => variant.ready);
                      const readiness = draftSize ? (hasReadySize ? labels.readiness.mixed : labels.readiness.draft) : labels.readiness.ready;
                      const photo = family.photo || p.photo;
                      return <div className="row product-row" key={family.id}>
                        <div className="row-identity">
                          {photo ? <img className="thumb" src={photo} alt="" loading="lazy" /> :
                            <CategoryIcon category={p.category} />}
                          <div className="grow">
                            <b>{p.name}</b>
                            <small>{p.category} · {quantity(family.variants.length, "size")}</small>
                            <span className="readiness" data-ready={!draftSize}>{readiness}</span>
                          </div>
                        </div>
                        <div className="row-actions">
                          {draftSize && (
                            <button className="secondary mark-ready" disabled={!revision}
                              onClick={() => open({ kind: "product", family, readyVariantId: draftSize.id, drawer: true })}>
                              {labels.readiness.mark}
                            </button>
                          )}
                          <button className="secondary edit-action" disabled={!revision} aria-label={"Edit " + p.name}
                            onClick={() => quickEdit(family)}>
                            <Pencil size={16} aria-hidden="true" /> Edit
                          </button>
                          <ShareProduct name={family.name} variant={family.variants.find(v => departmentCards.has(v.id))}
                            snapshot={id => open({kind:"snapshot", id})} disabled={!revision}/>
                          <ProductMenu {...productActions} family={family} disabled={!revision}
                            rates={() => open({ kind: "rate-grid", variantIds: family.variants.map(v => v.id) })} />
                        </div>
                      </div>;
                    })}
                    {!!revision && filtered.length === 0 &&
                      !(isLibrary && noProducts) &&
                      (!(isLibrary || isDepartment) || !folders.length) &&
                      (search && !noProducts
                        ? emptyPanel("No products match this search.", "Clear search", clearSearch, Search)
                        : emptyPanel(labels.empty.productSection, labels.empty.addProduct, () => open({ kind: "fast-entry" }), Package))}
                  </div>
                )}
              {tab === labels.customers && (
                <div className="rows">
                  <div className="customer-status-filter"><label>Customer status <select aria-label="Filter customer status" value={customerStatusFilter} onChange={e=>setCustomerStatusFilter(e.target.value)}><option value="">All active customers ({activeCustomers.length})</option>{[...CUSTOMER_STATUSES,"Not classified"].map(status=><option key={status} value={status}>{status} ({activeCustomers.filter(c=>(c.customerStatus||"Not classified")===status).length})</option>)}{recordTransport.current && <option value="Archived">Archived ({archivedCustomers.length})</option>}</select></label></div>
                  {visibleCustomers.map(c => (
                    <div className="row customer-row" key={c.id}>
                      <div className="row-identity">
                        <span className="tileicon blue"><Users size={19} aria-hidden="true" /></span>
                        <div className="grow">
                          <b>{c.name}</b>
                          <small>+{c.phone} · {c.collection}</small>
                          {(c.businessType || c.city || c.area) && <small className="customer-business-details">{[c.businessType,c.area,c.city].filter(Boolean).join(" · ")}</small>}
                          <span className="customer-status-tag" data-status={c.customerStatus || "unclassified"}>{c.customerStatus || "Not classified"}</span>
                          <span className="readiness" data-ready={c.consent}>
                            {viewingArchived ? "Archived" : c.consent ? "WhatsApp consent recorded" : "WhatsApp consent pending"}
                          </span>
                        </div>
                      </div>
                      <div className="row-actions">
                        <button className="secondary" disabled={!revision} onClick={() => open({kind:"customer-buying-list",customerId:c.id})}>Buying list ({c.buyingVariantIds?.length??0})</button>
                        <button className="secondary" disabled={!revision} onClick={() => open({kind:"customer-history",customerId:c.id})}>Product history</button>
                        <button className="secondary" disabled={!revision} onClick={() => draft(c)}>
                          <Send size={15} /> {viewingArchived ? "Quotations and drafts" : "Quotation"}
                        </button>
                        {viewingArchived
                          ? <button className="secondary" disabled={!revision} onClick={() => open({ kind: "customer-archive", c, action: "restore" })}>Restore</button>
                          : <>
                              <button className="secondary edit-action" disabled={!revision} aria-label={"Edit " + c.name}
                                onClick={() => open({ kind: "customer", c })}>
                                <Pencil size={16} aria-hidden="true" /> Edit
                              </button>
                              {recordTransport.current && <MoreMenu compact name={`Actions for ${c.name}`} actions={[
                                { label: "Archive customer", danger: true, disabled: !revision,
                                  run: () => open({ kind: "customer-archive", c, action: "archive" }) },
                              ]} />}
                            </>}
                      </div>
                    </div>
                  ))}
                  {revision && (!directoryCustomers.length && viewingArchived ? <p className="muted">No archived customers.</p> : !directoryCustomers.length
                    ? emptyPanel(
                        labels.empty.customers,
                        labels.empty.addContact,
                        () => open({ kind: "customer" }), Users,
                      )
                    : !visibleCustomers.length && emptyPanel("No matching contacts.", "Clear search", clearSearch, Search))}
                </div>
              )}
            </section>
            {isLibrary && (
              <details className="panel department-tools">
                <summary>Quotation and snapshot</summary>
                <section className="quick">
                  <label>
                    Customer
                    <select
                      value={selected}
                      onChange={(e) =>
                        choose(
                          activeCustomers.find((c) => c.id === e.target.value),
                        )
                      }
                    >
                      <option value="">Select a customer</option>
                      {activeCustomers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="link"
                    disabled={!revision}
                    onClick={() => open({ kind: "customer" })}
                  >
                    <UserPlus size={15} /> {labels.addCustomer}
                  </button>
                  <button className="secondary wide" disabled={!chosen} onClick={() => chosen && draft(chosen)}>
                    <Send size={17} /> Open quotation
                  </button>
                  <button
                    className="secondary wide"
                    disabled={!revision || !products.length}
                    onClick={() => open({ kind: "snapshot" })}
                  >
                    <Package size={16} /> Product snapshot
                  </button>
                </section>
              </details>
            )}
          </div>}
        </main>}
      </div>
      {status && (tab !== labels.send || status.startsWith("Product saved: ")) && (
        <div role="status" className="toast">
          {status}
          {status.startsWith("Product saved: ") && data.families.some(family => family.id === lastAddedId) &&
            <button type="button" className="secondary" onClick={() => quickEdit(data.families.find(family => family.id === lastAddedId)!)}>Open saved product</button>}
        </div>
      )}
      {modal && (
        <Dialog
          key={modal.kind}
          title={
            modal.kind === "product"
              ? modal.photoRun ? "Add size photos" : modal.copy ? "Duplicate product as draft" : modal.family
                ? modal.readyVariantId ? labels.readiness.title : "Edit product"
                : labels.addProduct
              : modal.kind === "archive-products" ? "Archive products"
              : modal.kind === "customer-archive" ? modal.action === "archive" ? "Archive customer" : "Restore customer"
              : modal.kind === "customer-buying-list" ? "Customer buying list"
              : modal.kind === "customer-history" ? "Customer product history"
              : modal.kind === "customer"
                ? modal.c
                  ? "Edit customer"
                  : labels.addCustomer
                : modal.kind === "rate"
                  ? "Update rate"
                  : modal.kind === "snapshot"
                    ? "Product snapshot"
                    : modal.kind === "collection"
                      ? modal.draftId ? "Edit collection draft" : modal.copyFrom ? "Duplicate collection" : modal.current
                        ? "Manage collection"
                        : "Create collection"
                      : modal.kind === "bulk"
                        ? labels.bulkMarkup
                        : modal.kind === "excel"
                          ? modal.assisted ? "AI-assisted catalogue import" : labels.catalogueExcel
                          : modal.kind === "fast-entry" ? modal.photoFiles ? "Photo Product Entry" : "Fast Product Entry"
                          : modal.kind === "help" ? labels.help.title
                          : modal.kind === "shares" ? labels.shareLinksTitle
                          : modal.kind === "taxonomy" ? "Manage organization"
                          : modal.kind === "tools" ? "Catalogue tools"
                          : modal.kind === "customer-import" ? labels.importCustomers
                          : modal.kind === "rate-grid" ? labels.updateRates : "Customer quotation"
          }
          dialogRef={editorDialog} close={() => void closeDialog()} back={() => void closeDialog("escape")}
          backLabel={workbench ? "Back to " + tab : undefined}
          restoreFocusTo=".catalogue-view-toggle button[aria-pressed=true], .show-guide, .heading-actions .primary:enabled, .smart-dashboard-heading .primary:enabled"
          layoutKey={(modal.kind==="product" && modal.photoRun) || modal.kind === "help" || modal.kind === "customer-history" || modal.kind === "customer-archive" ? undefined
            : modal.kind === "fast-entry" && modal.photoFiles ? "photo-entry"
            : modal.kind === "product" && modal.drawer ? "quick-edit"
            : modal.kind === "tools" ? "tools-" + selectedTool.toLowerCase().replaceAll(" ", "-")
            : modal.kind === "excel" && modal.assisted ? "assisted-import" : modal.kind}
          className={modal.kind === "fast-entry" || modal.kind === "product" || modal.kind === "rate-grid"
            ? modal.kind==="rate-grid"?"workspace-editor":modal.kind==="product"?modal.photoRun?"size-run-dialog":"workspace-editor wide-entry-editor product-editor-dialog"+(modal.drawer?" smart-edit-drawer":"")+(workbench?" workbench-dialog":""):
              modal.kind==="fast-entry"&&modal.photoFiles?"workspace-editor wide-entry-editor photo-first-dialog":"workspace-editor wide-entry-editor fast-editor-dialog"
            : modal.kind==="collection"?"workspace-dialog wide-tool-dialog collection-editor-dialog": ["tools", "excel", "taxonomy", "snapshot", "shares", "draft", "bulk", "customer-import", "customer-history", "customer-buying-list"].includes(modal.kind) ? "workspace-dialog wide-tool-dialog" : "workspace-dialog"}
        >
          {modal.kind === "product" && modal.queue && (
            <div className="complete-bar" role="status">
              <span>Completing {(modal.queueTotal ?? 0) - modal.queue.length} of {modal.queueTotal}</span>
              <button type="button" className="secondary" onClick={async () => {
                if (editorDialog.current?.querySelector('[data-dirty="true"]') && !(await confirmAction("Skip this product? Changes you have not saved will be lost."))) return;
                openQueued(data.families, modal.queue ?? [], modal.queueTotal ?? 0);
              }}>Skip</button>
              <button type="button" className="secondary" onClick={() => void closeDialog()}>Stop</button>
            </div>
          )}
          {workbench && <ProductRail workspace={data} current={workbench}
            initialFilters={tab === labels.products && browseMode === "products" ? { ...browseFilters, query } : undefined}
            choose={(family, variantId) => void closeDialog("close", { family, variantId })}
            add={() => void closeDialog("close", "new")} />}
          {modal.kind === "product" && (
            <FamilyForm
              saveDraft={saveProductDraft}
              key={modal.photoRun?JSON.stringify([modal.family?.id,modal.photoRun.targets[0].ids]):modal.family?.id ?? "new"}
              photoRun={modal.photoRun}
              skipProduct={()=>{
                if (modal.photoRun && !writes.current && productForm.current?.dataset.dirty==="false")
                  openPhotoRun(data.families,{...modal.photoRun,targets:modal.photoRun.targets.slice(1)});
              }}
              formRef={productForm}
              profileId={profile.id}
              initial={modal.family}
              workbench={!!workbench}
              copy={modal.copy}
              records={recordTransport.current}
              variantId={modal.variantId}
              readyVariantId={modal.readyVariantId}
              tree={departments}
              order={orderedDepartments}
              category={entryCategory}
              groups={data.collections}
              selectedCollection={entryCollection}
              cancel={() => void closeDialog()}
              onSave={async (family, nextDepartments, collections, departmentOrder, after) => {
                const conflict = conflictingSku(data.families, [family]);
                if (conflict) throw Error("The SKU " + conflict.sku + " is already in use.");
                const families = modal.family && !modal.copy
                  ? data.families.map((f) => f.id === family.id ? family : f)
                  : [...data.families, family];
                await save(
                  modal.photoRun ? { ...data, families } : { ...data, departments: nextDepartments, departmentOrder, collections, families },
                  modal.copy ? "Product draft created." : "Product saved.",
                );
                const destination = after && "edit" in after ? families.find(item=>item.id===after.edit) : undefined;
                if (destination) quickEdit(destination, after && "edit" in after ? after.variantId : undefined);
                else if (after && "add" in after) open({ kind: "fast-entry" });
                else if (modal.photoRun && after && "advance" in after) openPhotoRun(families,modal.photoRun);
                else if (modal.queue) openQueued(families, modal.queue, modal.queueTotal ?? 0);
                else D(null);
              }}
            />
          )}
          {modal.kind === "archive-products" && (
            <ArchiveProducts workspace={data} ids={modal.ids} close={archived => {
              restoreArchiveFocus.current = archived;
              D(null);
            }} save={save} />
          )}
          {modal.kind === "collection" && (
            <CollectionBuilder
              current={modal.current}
              copyFrom={modal.copyFrom} draftId={modal.draftId} initialFamilyIds={modal.familyIds}
              workspace={data}
              profileId={profile.id} initialCategory={entryCategory} hasPhotoLibrary={recordTransport.current}
              saveProduct={save}
              formRef={productForm}
              close={()=>D(null)} cancel={()=>void closeDialog()}
              onShare={recordTransport.current?(name)=>{shareActivity.setPrepared(null);D(null);navigate(labels.send);setShareGroup(name)}:undefined}
              onDraftAction={async (intent,name,ids)=>{
                const next = intent === "remove" ? deleteCollectionDraft(data,modal.draftId!) :
                  intent === "publish" ? publishCollectionDraft(data,name,ids,modal.draftId) :
                    saveCollectionDraft(data,name,ids,modal.draftId);
                await save(next,intent === "remove" ? "Collection draft deleted." :
                  intent === "publish" ? "Collection published." : "Collection draft saved.");
              }}
              onSave={(name, ids) =>
                save(
                  saveCollectionOrder(data,name,ids),
                  "Collection saved.",
                )
              }
            />
          )}
          {modal.kind === "snapshot" && (
            <Snapshot
              workspace={data} profileId={profile.id}
              businessName={profile.business_name}
              initialProduct={modal.id}
            />
          )}
          {modal.kind === "customer-archive" && <CustomerArchiveForm customer={modal.c} action={modal.action}
            workspace={data} save={save} close={() => D(null)} />}
          {modal.kind === "customer" && (
            <CustomerForm
              collections={allGroups}
              initial={modal.c}
              formRef={productForm}
              close={() => D(null)}
              cancel={() => void closeDialog()}
              onSave={async (c) => {
                if (
                  data.customers.some(
                    (x) => x.phone === c.phone && x.id !== c.id,
                  )
                )
                  throw Error(
                    "This number is already in the customer directory.",
                  );
                await save(
                  {
                    ...data,
                    customers: modal.c
                      ? data.customers.map((old) => (old.id === c.id ? c : old))
                      : [...data.customers, c],
                  },
                  "Customer saved.",
                );
                choose(c);
              }}
            />
          )}
          {modal.kind === "rate" && (
            <RateForm
              p={modal.p}
              close={() => D(null)} cancel={()=>void closeDialog()}
              onSave={({rate,mrp}) =>
                saveRates(
                  {
                    ...data,
                    families: data.families.map((f) =>
                      f.id !== modal.p.familyId
                        ? f
                        : {
                            ...f,
                            variants: f.variants.map((v) =>
                              v.id !== modal.p.id
                                ? v
                                : {
                                    ...v,
                                    ...mrpFields(mrp,v,new Date().toISOString()),
                                    rate,
                                    history: v.rate === rate ? v.history : [...v.history,{at:new Date().toISOString(),rate}],
                                  },
                            ),
                          },
                    ),
                  },
                  "Rate saved.",
                )
              }
            />
          )}
          {modal.kind === "customer-buying-list" && <CustomerBuyingList key={modal.customerId} workspace={data} customerId={modal.customerId} save={save} close={()=>void closeDialog()} onPrepare={recordTransport.current?()=>{shareActivity.setPrepared(null);D(null);navigate(labels.send);setShareCustomer(modal.customerId)}:undefined}/>}
          {modal.kind === "customer-history" && <CustomerProductHistory key={modal.customerId} workspace={data} customerId={modal.customerId} close={()=>void closeDialog()}/>}
          {modal.kind === "draft" && (
            <QuotationForm businessName={profile.business_name} key={modal.customerId} workspace={data} customerId={modal.customerId} formRef={productForm} save={save} />
          )}
          {modal.kind === "bulk" && (
            <BulkPricingForm workspace={data} variantIds={modal.variantIds} search={modal.search} save={saveRates} close={() => D(null)} cancel={() => void closeDialog()} />
          )}
          {modal.kind === "rate-grid" && <RateGridForm workspace={data} variantIds={modal.variantIds} formRef={productForm}
            save={saveRates} close={()=>D(null)} cancel={()=>void closeDialog()}/>}
          {modal.kind === "fast-entry" && (modal.photoFiles ?
            <PhotoFirstEntry formRef={productForm} workspace={data} profileId={profile.id}
              seed={modal.photoFiles} consumeSeed={() => D(current => current?.kind === "fast-entry" ? { ...current, photoFiles: [] } : current)}
              initialCategory={fastEntryCategory} initialCollection={entryCollection}
              onSave={save} close={() => D(null)} cancel={()=>void closeDialog()}/> :
            <FastEntryForm formRef={productForm} workspace={data} profileId={profile.id}
              initialCategory={fastEntryCategory}
              initialCollection={entryCollection}
              onSave={save} close={() => D(null)} cancel={()=>void closeDialog()} />
          )}
          {modal.kind === "excel" && (
            <CatalogueExcelDialog workspace={data} revision={revision} profileId={profile.id} records={recordTransport.current}
              refresh={refresh} assisted={modal.assisted} save={save} close={() => D(null)} cancel={()=>void closeDialog()} />
          )}
          {modal.kind === "help" && (
            <>
            <ol className="team-help">
              {[
                [labels.guide.product, labels.help.product],
                [labels.guide.rate, labels.help.rate],
                [labels.guide.customer, labels.help.customer],
                [labels.guide.link, labels.help.link],
              ].map(([title, detail]) => (
                <li key={title}><strong>{title}</strong><p>{detail}</p></li>
              ))}
            </ol>
            <StatusLegend />
            <TestToolsSwitch />
            <section className="advanced-help" aria-label="Advanced workflows">
              <h3>Work faster with Catalogue Studio</h3>
              {[
                ["Dashboard and private notes", "Open Dashboard to find missing photos, rates and sizes awaiting review. Pin notes, link them to tasks and dock them above or below the queue. Device notes stay on this browser. Open Synced notes to copy existing notes or save private notes to your owner account for another device."],
                ["Visual product board and catalogue builder", "Use Visual product board to review product stages and edit details. Use Catalogue builder to organize a collection and save its own product order without changing the master product order. Only verified Ready sizes are shared."],
                ["Product photos and WhatsApp", "In Send, optionally include product photos in a collection link. Photos are small snapshots, not original media. Review the link, choose Share on WhatsApp and select your recipient yourself. Mark sent only after sending. Revocation prevents new opens but cannot recall copies already received."],
                ["AI-assisted import and source evidence", "Use AI-assisted import to edit spreadsheet rows. In Source evidence review, choose the original file and prepare a prompt for ChatGPT. Import the proposal with the same file selected. Check each suggestion against the original before approving drafts. Never enter API keys in the catalogue."]
              ].map(([title,detail])=><details key={title}><summary>{title}</summary><p>{detail}</p></details>)}
            </section>
            </>
          )}
          {modal.kind === "shares" && <BuyerShares workspace={data} revision={revision} businessName={profile.business_name} profileId={profile.id} activity={shareActivity} />}
          {modal.kind === "customer-import" && <CustomerImport workspace={data} save={save} close={() => D(null)} />}
          {modal.kind === "taxonomy" && <TaxonomyManager workspace={data} profileId={profile.id} records={recordTransport.current} formRef={productForm}
            save={save} close={()=>{D(null);F("");Q("");setBrowseFilters({});setBrowseMode("products");}} />}
          {modal.kind === "tools" && <WorkspaceTools workspace={data} profileId={profile.id} save={save} formRef={productForm}
            records={recordTransport.current} tool={selectedTool}
            setTool={initialTool => D(current => current?.kind === "tools" ? { ...current, initialTool } : current)} edit={quickEdit} />}
        </Dialog>
      )}
    </div>
  );
}
type BuyerProduct = Pick<
  Product,
  "id" | "familyId" | "name" | "variant" | "category" | "unit" | "photo" | "brand"
>;

function Buyer({ profile, checkSession }: { profile: OwnerProfile; checkSession: () => Promise<void> }) {
  const raw =
    new URLSearchParams(location.search).get("collection") || "Full catalog";
  const group = raw;
  const [items, I] = useState<BuyerProduct[]>([]),
    [state, S] = useState("Loading catalog…"),
    [find, F] = useState(""),
    [qty, Q] = useState<Record<string, number>>({}),
    [copied, setCopied] = useState("");
  async function load() {
    S("Loading catalog…");
    try {
      const r = await fetch(
        "/api/buyer?collection=" + encodeURIComponent(group),
        { headers: { "X-Owner-Profile": profile.id } },
      );
      if (r.status === 404) {
        I([]);
        S("This collection is unavailable.");
        return;
      }
      if (r.status === 401 || r.status === 403) await checkSession();
      if (!r.ok) throw Error();
      const d = await r.json();
      I(d.products);
      S("");
    } catch {
      S("The catalog could not load. Please refresh.");
    }
  }
  useEffect(() => {
    void load();
  }, [group, profile.id, checkSession]);
  const [sizeChoices, chooseSize] = useState<Record<string, string>>({});
  const buyerFamilies = new Map<string, BuyerProduct[]>();
  for (const item of items) {
    if (
      ![item.name, item.brand, item.variant, item.category]
        .join(" ")
        .toLowerCase()
        .includes(find.trim().toLowerCase())
    )
      continue;
    const groupItems = buyerFamilies.get(item.familyId) || [];
    groupItems.push(item);
    buyerFamilies.set(item.familyId, groupItems);
  }
  const selected = items.filter((p) => qty[p.id] > 0);
  const message =
    "Hello " + profile.business_name + ", please quote the following items:\n" +
    selected
      .map(
        (p) =>
          p.name + (p.brand ? " · " + p.brand : "") +
          (p.variant ? " — " + p.variant : "") +
          " · " +
          qty[p.id] +
          " × " +
          p.unit,
      )
      .join("\n");
  return (
    <div className="buyer">
      <header>
        <img src="/logo.png" alt="XL Traders" />
        <span>Buyer preview</span>
        <a className="secondary" href="/">
          Workspace
        </a>
      </header>
      <main>
        <div className="heading">
          <div>
            <h1>{group}</h1>
            <p>
              Select items and quantities for an enquiry.
            </p>
          </div>
        </div>
        <SearchBox value={find} set={F} placeholder="Search this collection" />
        {state ? (
          <Notice>
            {state}{" "}
            <button className="link" onClick={() => void load()}>
              <RefreshCw size={14} /> Refresh
            </button>
          </Notice>
        ) : items.length === 0 ? (
          <div className="empty panel">
            <ShoppingBasket size={36} />
            <h2>This collection is waiting for its first product.</h2>
            <p>
              Verified items will appear here with photos and selling units.
            </p>
          </div>
        ) : (
          <div className="buyergrid">
            {Array.from(buyerFamilies, ([familyId, variants]) => {
              const p =
                variants.find((item) => item.id === sizeChoices[familyId]) ||
                variants[0];
              return (
                <article className="panel productcard" key={familyId}>
                  <img src={p.photo} alt={p.name} />
                  <div>
                    <small>{p.category}</small>
                    <h3>{p.name}</h3>
                    {variants.length > 1 && (
                      <label>
                        Brand and size
                        <select
                          value={p.id}
                          onChange={(e) =>
                            chooseSize({
                              ...sizeChoices,
                              [familyId]: e.target.value,
                            })
                          }
                        >
                          {variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {[v.brand,v.variant,v.unit].filter(Boolean).join(" · ")}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <p>
                      {variants.length === 1 && p.brand ? p.brand+" · " : ""}
                      {variants.length === 1 && p.variant
                        ? p.variant + " · "
                        : ""}
                      Per {p.unit.toLowerCase()}
                    </p>
                    <b>Ask for rate</b>
                    <label>
                      Quantity
                      <input
                        type="number"
                        min="0"
                        max="99999"
                        step="1"
                        value={qty[p.id] || ""}
                        placeholder="0"
                        onChange={(e) =>
                          Q({
                            ...qty,
                            [p.id]: Math.min(
                              99999,
                              Math.max(
                                0,
                                Math.floor(Number(e.target.value) || 0),
                              ),
                            ),
                          })
                        }
                      />
                    </label>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {items.length > 0 && !buyerFamilies.size && (
          <p>No items match this search.</p>
        )}
        {selected.length > 0 && (
          <div className="enquiry">
            <b>{selected.length} selected</b>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message);
                  setCopied("Enquiry copied.");
                } catch {
                  setCopied("Could not copy the enquiry.");
                }
              }}
            >
              Copy enquiry
            </button>
            {copied && <span role="status">{copied}</span>}
          </div>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  location.pathname === "/share" || location.pathname === "/share/test" ? <SharedCatalogue test={location.pathname === "/share/test"} /> : <SessionBoundary>
    {(session) => location.pathname === "/buyer"
      ? <Buyer key={session.profile.id} {...session} />
      : <App key={session.profile.id} {...session} />}
  </SessionBoundary>,
);

function TestToolsSwitch() {
  const on = useTestTools();
  return <label className="check test-tools-switch"><input type="checkbox" checked={on} onChange={e => setTestTools(e.target.checked)} /> Show test tools (TEST sample catalogue, designated contact link and test collections)</label>;
}

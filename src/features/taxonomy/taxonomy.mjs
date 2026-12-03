// Plans owner-only taxonomy edits without mutating the input or touching archived
// records, price history, confirmed quotations or extraction source evidence.
// Callers must save the complete plan using the existing workspace revision CAS.
const FULL = "Full catalog";
const lower = value => value.toLowerCase();
const replace = (values, from, to) => values.map(value => value === from ? to : value);
const clean = value => {
  if (typeof value !== "string") throw Error("Enter a name.");
  const name = value.trim();
  if (!name || name.length > 100 || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(name) ||
      [...name].some(char => /\p{L}/u.test(char) && !/\p{Script=Latin}/u.test(char)) ||
      ["__proto__", "constructor", "prototype", lower(FULL)].includes(lower(name)))
    throw Error("Enter a valid English name, up to 100 characters.");
  return name;
};
const distinct = (names, proposed, previous) => {
  if (names.some(name => name !== previous && lower(name) === lower(proposed)))
    throw Error("That name already exists.");
};

export function planTaxonomy(workspace, command, archived = null) {
  const {kind, action, current} = command;
  if (!["department","category","collection"].includes(kind) ||
      !["create","rename","delete"].includes(action)) throw Error("Unknown organization action.");
  const order = workspace.departmentOrder ?? Object.keys(workspace.departments);
  const categories = order.flatMap(dept => workspace.departments[dept]);
  const names = kind === "department" ? order : kind === "category" ? categories : workspace.collections;
  if (action !== "create" && !names.includes(current)) throw Error("This entry no longer exists.");
  if (action !== "create" && lower(current) === lower(FULL)) throw Error("Full catalog is protected.");
  const name = action === "delete" ? "" : clean(command.name);
  if (action !== "delete") distinct(names,name,action === "rename" ? current : undefined);
  if (action === "rename" && name === current) throw Error("Enter a different name.");
  const next = {...workspace};
  const affectedCategories = kind === "department" ? (workspace.departments[current] ?? []) : kind === "category" ? [current] : [];
  const affects = family => kind === "collection" ? family.collections.includes(current) : affectedCategories.includes(family.category);
  const products = action === "create" ? 0 : workspace.families.filter(affects).length;
  const customers = kind === "collection" && action !== "create" ? workspace.customers.filter(c => c.collection === current).length : 0;
  const presets = action !== "create" && kind !== "collection" ? (workspace.entryPresets ?? []).filter(p => affectedCategories.includes(p.category)).length : 0;
  const recovery = workspace.entryRecovery?.entry;
  const draft = action !== "create" && !!recovery && (kind === "collection" ? recovery.collections.includes(current) : affectedCategories.includes(recovery.category));
  // Department rename doesn't change any archived family category identifier.
  if (action !== "create" && !(kind === "department" && action === "rename")) {
    if (!Array.isArray(archived)) throw Error("Verify archived products before changing this entry.");
    if (archived.some(affects)) throw Error("Archived products use this entry. Restore or reorganize them first.");
  }
  let department;
  if (kind === "category" && action !== "create")
    department = order.find(dept => workspace.departments[dept].includes(current));
  if (kind === "department") {
    if (action === "create") {
      const first = clean(command.firstCategory);
      distinct(categories, first);
      next.departments = {...workspace.departments, [name]:[first]};
      next.departmentOrder = [...order,name];
    } else if (action === "rename") {
      next.departments = Object.fromEntries(order.map(dept => [dept === current ? name : dept,workspace.departments[dept]]));
      next.departmentOrder = replace(order,current,name);
    } else {
      if (order.length === 1) throw Error("Keep at least one department.");
      if (products || presets || draft) throw Error("This department has products, saved presets or a draft. Move or clear those dependencies first.");
      next.departmentOrder = order.filter(dept => dept !== current);
      next.departments = Object.fromEntries(next.departmentOrder.map(dept => [dept,workspace.departments[dept]]));
    }
  } else if (kind === "category") {
    if (action === "create") {
      if (!order.includes(command.department)) throw Error("Choose an existing department.");
      next.departments = {...workspace.departments,[command.department]:[...workspace.departments[command.department],name]};
    } else if (action === "rename") {
      next.departments = {...workspace.departments,[department]:replace(workspace.departments[department],current,name)};
      next.families = workspace.families.map(f => f.category === current ? {...f,category:name} : f);
      if (workspace.entryPresets) next.entryPresets = workspace.entryPresets.map(p => p.category === current ? {...p,category:name} : p);
      if (draft) next.entryRecovery = {...workspace.entryRecovery,entry:{...recovery,category:name}};
    } else {
      if (workspace.departments[department].length === 1) throw Error("Keep at least one category in a department, or delete the empty department.");
      if (products || presets || draft) throw Error("This category has products, saved presets or a draft. Move or clear those dependencies first.");
      next.departments = {...workspace.departments,[department]:workspace.departments[department].filter(c => c !== current)};
    }
  } else {
    if (action === "create") next.collections = [...workspace.collections,name];
    else if (action === "rename") {
      next.collections = replace(workspace.collections,current,name);
      if (workspace.collectionOrder) next.collectionOrder = workspace.collectionOrder.map(entry => entry.name === current ? {...entry,name} : entry);
      next.families = workspace.families.map(f => affects(f) ? {...f,collections:replace(f.collections,current,name)} : f);
      next.customers = workspace.customers.map(c => c.collection === current ? {...c,collection:name} : c);
      if (draft) next.entryRecovery = {...workspace.entryRecovery,entry:{...recovery,collections:replace(recovery.collections,current,name)}};
    } else {
      if (customers && (!command.replacement || command.replacement === current ||
          ![FULL,...workspace.collections].includes(command.replacement))) throw Error("Choose a replacement collection for affected customers.");
      next.collections = workspace.collections.filter(c => c !== current);
      if (workspace.collectionOrder) next.collectionOrder = workspace.collectionOrder.filter(entry => entry.name !== current);
      next.families = workspace.families.map(f => affects(f) ? {...f,collections:f.collections.filter(c => c !== current)} : f);
      next.customers = workspace.customers.map(c => c.collection === current ? {...c,collection:command.replacement} : c);
      if (draft) next.entryRecovery = {...workspace.entryRecovery,entry:{...recovery,collections:recovery.collections.filter(c => c !== current)}};
    }
  }
  return {next, products, customers, presets, draft, categories: kind === "department" ? affectedCategories.length : 0};
}

export function taxonomySiblings(workspace, kind, current) {
  if (kind === "collection") return workspace.collections;
  const order = workspace.departmentOrder ?? Object.keys(workspace.departments);
  if (kind === "department") return order;
  const department = order.find(value => workspace.departments[value].includes(current));
  return department ? workspace.departments[department] : [];
}

export function reorderTaxonomy(workspace, kind, current, offset) {
  if (!["department", "category", "collection"].includes(kind) || ![-1, 1].includes(offset))
    throw Error("Invalid organization move.");
  const siblings = taxonomySiblings(workspace, kind, current);
  const from = siblings.indexOf(current);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= siblings.length) throw Error("This entry cannot move there.");
  const ordered = [...siblings];
  [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
  if (kind === "collection") return {...workspace, collections: ordered};
  if (kind === "department") return {...workspace, departmentOrder: ordered};
  const department = Object.keys(workspace.departments).find(value => workspace.departments[value] === siblings);
  return {...workspace, departments: {...workspace.departments, [department]: ordered}};
}

// Bounded, fail-closed pagination. An unavailable or truncated archive is not an empty archive.
export async function readArchivedFamilies(loadPage) {
  const rows = [], seen = new Set();
  let cursor = null;
  for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
    const page = await loadPage(cursor);
    if (!page || !Array.isArray(page.items) || page.items.length > 100 ||
        !(page.nextCursor === null || typeof page.nextCursor === "string" && /^[A-Za-z0-9-]{1,64}$/.test(page.nextCursor)))
      throw Error("Could not verify archived products.");
    for (const item of page.items) {
      if (!item || typeof item.id !== "string" || seen.has(item.id) || !item.value ||
          typeof item.value.category !== "string" || !Array.isArray(item.value.collections) ||
          !item.value.collections.every(value => typeof value === "string"))
        throw Error("Could not verify archived products.");
      seen.add(item.id);
      rows.push(item.value);
    }
    if (page.nextCursor === null) return rows;
    if (!page.items.length || page.nextCursor !== page.items.at(-1).id || cursor === page.nextCursor)
      throw Error("Could not verify archived products.");
    cursor = page.nextCursor;
  }
  throw Error("Archive too large to verify here. No changes were saved.");
}

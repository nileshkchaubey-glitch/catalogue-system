const FULL = "Full catalog";
const recordId = /^[A-Za-z0-9-]{1,64}$/;
const maxMembership = 15000;
const maxDrafts = 30;

function validMemberIds(ids) {
  return Array.isArray(ids) && ids.length <= maxMembership &&
    new Set(ids).size === ids.length && ids.every(id => typeof id === "string" && recordId.test(id));
}

function validDraftName(name) {
  return typeof name === "string" && !!name && name === name.trim() && name.length <= 100 &&
    name.toLowerCase() !== FULL.toLowerCase() && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(name) &&
    [...name].every(char => !/\p{L}/u.test(char) || /\p{Script=Latin}/u.test(char));
}

// Collection order is independent of global family order and membership.
export function orderedCollectionFamilies(workspace, name) {
  if (name === FULL) return workspace.families;
  const members = workspace.families.filter(f => f.collections.includes(name));
  const ids = workspace.collectionOrder?.find(entry => entry.name === name)?.familyIds ?? [];
  const byId = new Map(members.map(f => [f.id, f]));
  const ordered = [];
  for (const id of ids) {
    if (byId.has(id)) { ordered.push(byId.get(id)); byId.delete(id); }
  }
  // A later membership edit or archive restore must not hide products.
  return [...ordered, ...byId.values()];
}
export function validCollectionOrder(workspace) {
  const order = workspace.collectionOrder;
  if (order === undefined) return true;
  if (!Array.isArray(order) || order.length > workspace.collections.length) return false;
  const names = new Set();
  return order.every(entry => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        Object.keys(entry).length !== 2 || !workspace.collections.includes(entry.name) ||
        names.has(entry.name) || !validMemberIds(entry.familyIds)) return false;
    names.add(entry.name);
    return true;
  });
}
export function saveCollectionOrder(workspace, name, ids) {
  const selected = new Set(ids);
  const known = new Set(workspace.families.map(family => family.id));
  if (selected.size !== ids.length || ids.some(id => !known.has(id))) throw Error("Invalid collection selection.");
  const next = {
    ...workspace,
    collections: workspace.collections.includes(name) ? workspace.collections : [...workspace.collections, name],
    collectionOrder: [...(workspace.collectionOrder ?? []).filter(entry => entry.name !== name), {name, familyIds: [...ids]}],
    families: workspace.families.map(f => {
      const included = f.collections.includes(name);
      return included === selected.has(f.id) ? f : {...f, collections: included ? f.collections.filter(g => g !== name) : [...f.collections, name]};
    })
  };
  if (!validCollectionOrder(next)) throw Error("Invalid collection order.");
  return next;
}

export function validCollectionDrafts(workspace) {
  const drafts = workspace.collectionDrafts;
  if (!Object.hasOwn(workspace, "collectionDrafts")) return true;
  if (!Array.isArray(drafts) || drafts.length > maxDrafts) return false;
  const ids = new Set();
  const names = new Set();
  return drafts.every(draft => {
    if (!draft || Object.keys(draft).length !== 3 ||
        typeof draft.id !== "string" || !recordId.test(draft.id) || ids.has(draft.id) ||
        !validDraftName(draft.name) || names.has(draft.name.toLowerCase()) ||
        !validMemberIds(draft.familyIds)) return false;
    ids.add(draft.id);
    names.add(draft.name.toLowerCase());
    return true;
  });
}

export function collectionCopyName(workspace, source) {
  const names = new Set([...workspace.collections, ...(workspace.collectionDrafts ?? []).map(draft => draft.name)]
    .map(name => name.toLowerCase()));
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? " (copy)" : ` (copy ${i})`;
    const candidate = source.slice(0, 100 - suffix.length).trimEnd() + suffix;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
}

export function saveCollectionDraft(workspace, name, familyIds, id) {
  const drafts = workspace.collectionDrafts ?? [];
  if (id !== undefined && !drafts.some(draft => draft.id === id)) throw Error("This draft no longer exists.");
  if (!validDraftName(name)) throw Error("Enter a valid English collection name.");
  if (drafts.some(draft => draft.id !== id && draft.name.toLowerCase() === name.toLowerCase()))
    throw Error("Choose a different draft name.");
  if (id === undefined && drafts.length >= maxDrafts) throw Error("Manage an existing draft before saving another copy.");
  const draft = {id: id ?? crypto.randomUUID(), name, familyIds: [...familyIds]};
  const next = { ...workspace, collectionDrafts: id === undefined ? [...drafts, draft] :
    drafts.map(old => old.id === id ? draft : old) };
  if (!validCollectionDrafts(next)) throw Error("Invalid collection draft.");
  return next;
}

export function deleteCollectionDraft(workspace, id) {
  if (!workspace.collectionDrafts?.some(draft => draft.id === id)) throw Error("This draft no longer exists.");
  return { ...workspace, collectionDrafts: workspace.collectionDrafts.filter(draft => draft.id !== id) };
}

export function publishCollectionDraft(workspace, name, familyIds, id) {
  if (!validDraftName(name) || workspace.collections.some(group => group.toLowerCase() === name.toLowerCase()))
    throw Error("Choose a unique English collection name before publishing.");
  const base = id === undefined ? workspace : deleteCollectionDraft(workspace, id);
  return saveCollectionOrder(base, name, familyIds);
}

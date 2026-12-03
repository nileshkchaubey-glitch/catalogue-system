// Collection order is independent of global family order and membership.
export function orderedCollectionFamilies(workspace, name) {
  if (name === "Full catalog") return workspace.families;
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
        names.has(entry.name) || !Array.isArray(entry.familyIds) || entry.familyIds.length > 15000 ||
        new Set(entry.familyIds).size !== entry.familyIds.length ||
        !entry.familyIds.every(id => typeof id === "string" && /^[A-Za-z0-9-]{1,64}$/.test(id))) return false;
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

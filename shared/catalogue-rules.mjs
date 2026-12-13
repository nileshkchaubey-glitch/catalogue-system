// Rules only add members. Existing manual selections and removals survive unrelated edits.
export function validCatalogueRules(workspace) {
  const rules = workspace.catalogueRules;
  if (rules === undefined) return true;
  if (!Array.isArray(rules) || rules.length > workspace.collections.length) return false;
  const categories = new Set(Object.values(workspace.departments).flat());
  const seen = new Set();
  for (const rule of rules) {
    if (!rule || Object.keys(rule).length !== 2 || !workspace.collections.includes(rule.name) ||
        !categories.has(rule.category) || seen.has(rule.name)) return false;
    seen.add(rule.name);
  }
  return true;
}

export function ruleMatches(family, category) {
  return !!category && family?.category === category && family.variants.some(size => size.ready);
}

export function applyCatalogueRules(previous, next) {
  if (!next.catalogueRules?.length) return next;
  const categories = new Set(Object.values(next.departments).flat());
  const rules = next.catalogueRules.filter(r => categories.has(r.category) && next.collections.includes(r.name));
  const before = new Map(previous.families.map(f => [f.id, f]));
  const byCategory = new Map();
  for (const rule of rules) {
    const list = byCategory.get(rule.category) ?? [];
    list.push(rule.name);
    byCategory.set(rule.category, list);
  }
  const families = next.families.map(f => {
    const names = byCategory.get(f.category);
    if (!names || !ruleMatches(f, f.category) || ruleMatches(before.get(f.id), f.category)) return f;
    const added = names.filter(name => !f.collections.includes(name));
    return added.length ? { ...f, collections: [...f.collections, ...added] } : f;
  });
  return { ...next, catalogueRules: rules, families };
}

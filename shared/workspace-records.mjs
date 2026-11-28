// The existing editor works with a workspace. Storage works with one row per
// entity, with variant rows linked to their family. Only changed rows travel.
const collections = [
  ["customer", "customers"], ["draft", "quoteDrafts"], ["snapshot", "quoteSnapshots"], ["extraction", "extractionJobs"],
];
const key = ({ kind, id }) => `${kind}:${id}`;
const identifier = /^[A-Za-z0-9-]{1,64}$/;
const kinds = new Set(["settings", "family", "variant", ...collections.map(([kind]) => kind)]);
const reservedSettings = ["families", ...collections.map(([, field]) => field)];

export function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(name => Object.hasOwn(b, name) && sameValue(a[name], b[name]));
}

function record(kind, value, position, parent = null) {
  return { kind, id: value.id, parent, position, value };
}

export function workspaceRecords(workspace) {
  const { families, customers, quoteDrafts, quoteSnapshots, extractionJobs, ...settings } = workspace;
  const records = [{ kind: "settings", id: "workspace", parent: null, position: 0,
    value: { settings, hasDrafts: quoteDrafts !== undefined, hasSnapshots: quoteSnapshots !== undefined,
      hasExtraction: extractionJobs !== undefined } }];
  families.forEach(({ variants, ...family }, position) => {
    records.push(record("family", family, position));
    variants.forEach((variant, order) => records.push(record("variant", variant, order, family.id)));
  });
  customers.forEach((customer, position) => records.push(record("customer", customer, position)));
  quoteDrafts?.forEach((draft, position) => records.push(record("draft", draft, position)));
  quoteSnapshots?.forEach((snapshot, position) => records.push(record("snapshot", snapshot, position)));
  extractionJobs?.forEach((job, position) => records.push(record("extraction", job, position)));
  return records;
}

export function recordChanges(previous, next) {
  const prior = new Map(workspaceRecords(previous).map(row => [key(row), row]));
  const changes = [];
  for (const row of workspaceRecords(next)) {
    const rowKey = key(row);
    if (!sameValue(row, prior.get(rowKey))) changes.push(row);
    prior.delete(rowKey);
  }
  for (const { kind, id } of prior.values()) changes.push({ kind, id, remove: true });
  return changes;
}

export function applyRecordChanges(workspace, changes) {
  if (!Array.isArray(changes) || changes.length > 15000) throw Error("Invalid changes.");
  const records = new Map(workspaceRecords(workspace).map(row => [key(row), row]));
  const seen = new Set();
  for (const change of changes) {
    if (!change || !kinds.has(change.kind) || typeof change.id !== "string" || !identifier.test(change.id))
      throw Error("Invalid record.");
    const rowKey = key(change);
    if (seen.has(rowKey)) throw Error("Duplicate record.");
    seen.add(rowKey);
    if (change.remove === true) {
      if (change.kind === "settings" || change.kind === "snapshot" || !records.delete(rowKey))
        throw Error("Cannot remove this record.");
      continue;
    }
    const { kind, id, parent, position, value } = change;
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        !Number.isSafeInteger(position) || position < 0 || position > 1000000 ||
        (kind === "variant" ? typeof parent !== "string" || !identifier.test(parent) : parent !== null) ||
        (kind === "settings" ? id !== "workspace" || position !== 0 ||
          !value.settings || typeof value.settings !== "object" || Array.isArray(value.settings) ||
          reservedSettings.some(field => Object.hasOwn(value.settings, field)) ||
          typeof value.hasDrafts !== "boolean" || typeof value.hasSnapshots !== "boolean" ||
          typeof value.hasExtraction !== "boolean" : value.id !== id))
      throw Error("Invalid record fields.");
    if (kind === "variant" && records.has(rowKey) && records.get(rowKey).parent !== parent)
      throw Error("A variant must stay with its original product.");
    records.set(rowKey, { kind, id, parent, position, value });
  }

  const { hasDrafts, hasSnapshots, hasExtraction, settings } = records.get("settings:workspace").value;
  const present = { customer: true, draft: hasDrafts, snapshot: hasSnapshots, extraction: hasExtraction };
  const ordered = [...records.values()].sort((a, b) => a.position - b.position);
  const groups = new Map();
  for (const row of ordered) {
    const group = row.parent ? `family:${row.parent}` : row.kind;
    if (row.parent && !records.has(group)) throw Error("Variant has no product.");
    if (!groups.has(group)) groups.set(group, []);
    const values = groups.get(group);
    if (row.position !== values.length) throw Error("Invalid record order.");
    values.push(row.value);
  }
  const doc = { ...settings, families: (groups.get("family") ?? []).map(family =>
    ({ ...family, variants: groups.get(`family:${family.id}`) ?? [] })), customers: [] };
  for (const [kind, field] of collections) {
    if (present[kind] || groups.has(kind))
      doc[field] = groups.get(kind) ?? [];
  }
  return doc;
}

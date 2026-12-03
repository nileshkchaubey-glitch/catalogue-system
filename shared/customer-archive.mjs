const isoInstant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const validTime = value => typeof value === "string" && isoInstant.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

export function isCustomerArchived(customer) {
  return !!customer?.archive && customer.archive.restoredAt === undefined;
}

export function validCustomerArchive(customer) {
  if (customer.archive === undefined) return true;
  const archive = customer.archive;
  return !!archive && Object.getPrototypeOf(archive) === Object.prototype &&
    Object.keys(archive).every(key => ["at", "previousConsent", "restoredAt"].includes(key)) &&
    validTime(archive.at) && typeof archive.previousConsent === "boolean" &&
    (archive.restoredAt === undefined ? customer.consent === false :
      validTime(archive.restoredAt) && archive.restoredAt >= archive.at);
}

export function changeCustomerArchive(workspace, id, action, now) {
  const current = workspace.customers.find(customer => customer.id === id);
  if (!current || isCustomerArchived(current) === (action === "archive"))
    throw Error("This customer changed. Refresh the directory.");
  const archive = action === "archive"
    ? { at: now, previousConsent: current.consent }
    : { ...current.archive, restoredAt: now };
  const updated = { ...current, archive, consent: false };
  if (!validCustomerArchive(updated)) throw Error("The customer archive date is invalid.");
  return { ...workspace, customers: workspace.customers.map(customer => customer.id === id ? updated : customer) };
}

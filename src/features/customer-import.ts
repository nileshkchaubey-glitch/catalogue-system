import { digits, english, fullCatalog } from "../model.ts";
import type { Customer, Workspace } from "../model.ts";
import { BUSINESS_TYPES, CUSTOMER_STATUSES, validCustomerBusiness } from "../../shared/customer-business.mjs";

export function parseCustomers(text: string, workspace: Workspace): Customer[] {
  if (text.length > 200000) throw Error("Import up to 500 customers at a time.");
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
  if (["name\tphone","name\tphone\tcollection","name\tphone\tcollection\tcity\tarea\tbusiness type","name\tphone\tcollection\tcity\tarea\tbusinesstype","name\tphone\tcollection\tcity\tarea\tbusiness type\tcustomer status","name\tphone\tcollection\tcity\tarea\tbusinesstype\tcustomerstatus"].includes(lines[0]?.trim().toLowerCase())) lines.shift();
  if (!lines.length || lines.length > 500) throw Error("Paste 1–500 customers from a spreadsheet.");
  const seen = new Set(workspace.customers.map(customer => customer.phone));
  return lines.map((line, i) => {
    const columns = line.split("\t").map(cell => cell.trim());
    const [name = "", number = "", collection = "", city = "", area = "", type = "", status = ""] = columns;
    const customerStatus = CUSTOMER_STATUSES.find(value=>value.toLowerCase()===status.toLowerCase()) ?? status;
    const businessType = BUSINESS_TYPES.find(value=>value.toLowerCase()===type.toLowerCase()) ?? type;
    const phone = digits(number);
    if (columns.length > 7 || !name || name.length > 100 || !english(name) ||
        !/^[+0-9\s()-]+$/.test(number) || !/^\d{8,15}$/.test(phone))
      throw Error(`Row ${i + 1} needs a name and a phone number with 8–15 digits.`);
    if (seen.has(phone)) throw Error(`Row ${i + 1} repeats a phone number already in the directory or pasted list.`);
    if (collection && collection !== fullCatalog && !workspace.collections.includes(collection))
      throw Error(`Row ${i + 1} has an unknown collection.`);
    if (!validCustomerBusiness({city,area,businessType,customerStatus})) throw Error("Row "+(i+1)+" has an invalid city, area or business type or customer status.");
    seen.add(phone);
    return { id: crypto.randomUUID(), name, phone, collection: collection || fullCatalog, consent: false, ...(city?{city}:{}), ...(area?{area}:{}), ...(businessType?{businessType}:{}), ...(customerStatus?{customerStatus}:{}) };
  });
}

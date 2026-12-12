type MasterKind = "department" | "category" | "collection";

// These names were retained during the approved XL Traders master update.
const legacyCategories = new Set(["Plastic containers", "Areca plates", "Paper plates and bowls"]);

export function masterEntryStatus(departments: Record<string, string[]>, kind: MasterKind, name: string) {
  const xlMaster = departments["Food Packaging"]?.includes("Rigid Plastic Containers") ||
    departments["Disposable Tableware & Catering"]?.includes("Areca Tableware");
  if (!xlMaster) return undefined;
  if (kind === "category" && legacyCategories.has(name)) return "Legacy";
  if (kind === "collection") {
    if (name === "Aluminium Foil Containers") return "Legacy";
    if (name === "test" || name === "test -2") return "Test";
  }
}

// Where each retained legacy category should go in the approved master.
const legacyMoves: Record<string, string> = {
  "Plastic containers": "Rigid Plastic Containers",
  "Areca plates": "Areca Tableware",
  "Paper plates and bowls": "Paper Plates & Bowls",
};
// Categories offered in a picker: legacy ones only for a product already in one.
export function pickableCategories(departments: Record<string, string[]>, department: string, current = "") {
  return (departments[department] ?? []).filter(name => name === current || masterEntryStatus(departments, "category", name) !== "Legacy");
}
export function firstPickableCategory(departments: Record<string, string[]>, department: string) {
  return pickableCategories(departments, department)[0] ?? departments[department]?.[0] ?? "";
}
export function legacyCategoryHint(departments: Record<string, string[]>, category: string) {
  if (masterEntryStatus(departments, "category", category) !== "Legacy") return "";
  return "Legacy category" + (legacyMoves[category] ? " — move to " + legacyMoves[category] : "") + ".";
}

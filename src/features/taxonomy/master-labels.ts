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

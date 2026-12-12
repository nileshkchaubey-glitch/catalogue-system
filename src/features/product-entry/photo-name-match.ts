// Suggest a product and size for a photo from its file name, e.g.
// "450ml_Aluminum_Container_(_1500_pcs_).png" -> Aluminium Foil Container with Lid / 450 ml.
import type { Family } from "../../model.ts";

const spelling: Record<string, string> = { aluminum: "aluminium", ltr: "l", litre: "l", liter: "l", litres: "l", liters: "l", gm: "g", gms: "g", grams: "g", kgs: "kg", mtr: "m", meter: "m", metre: "m" };
const ignore = new Set(["pcs", "pc", "pieces", "piece", "pack", "packs", "carton", "with", "and", "the", "for", "img", "image", "photo", "copy", "final", "new", "of"]);

// Canonical tokens: words, measures like "450ml" / "1l" / "10kg", and sizes like "5x7".
export function nameTokens(text: string): { words: Set<string>; measures: Set<string> } {
  let s = text.toLowerCase().replace(/\.[a-z0-9]{2,5}$/, "").replace(/[×]/g, "x").replace(/[_()[\]{},+|/\\-]+/g, " ");
  s = s.replace(/(\d)\s*x\s*(\d)/g, "$1x$2");
  s = s.replace(/(\d+(?:\.\d+)?)\s*(ml|ltr|litres?|liters?|l|kgs?|kg|gms?|grams?|g|mtr|metre|meter|m|mm|cm|inch|in)\b/g, (_m, n: string, u: string) => " " + Number(n) + (spelling[u] ?? u) + " ");
  const words = new Set<string>(), measures = new Set<string>();
  for (let token of s.split(/\s+/).filter(Boolean)) {
    token = spelling[token] ?? token;
    if (/^\d+(\.\d+)?(ml|l|kg|g|m|mm|cm|inch|in)$/.test(token) || /^\d+(\.\d+)?x\d+(\.\d+)?$/.test(token)) {
      measures.add(token.replace(/^(\d+(?:\.\d+)?)l$/, (_m, n: string) => Number(n) * 1000 + "ml"));
      if (/^\d+(\.\d+)?ml$/.test(token) && Number(token.slice(0, -2)) % 1000 === 0) measures.add(Number(token.slice(0, -2)) / 1000 + "l");
    } else if (/^[a-z]{3,}$/.test(token) && !ignore.has(token)) words.add(token.endsWith("s") && token.length > 4 ? token.slice(0, -1) : token);
    else if (/^\d{1,3}$/.test(token)) words.add("#" + token);
  }
  return { words, measures };
}

export type PhotoMatch = { familyId: string; variantId?: string; confidence: "High" | "Medium" | "Low"; score: number };

export function matchPhotoName(fileName: string, families: Family[]): PhotoMatch | null {
  const file = nameTokens(fileName);
  let best: PhotoMatch | null = null;
  for (const family of families) {
    const name = nameTokens(family.name + " " + family.category);
    const shared = [...name.words].filter(w => file.words.has(w)).length;
    if (![...name.words].some(w => !w.startsWith("#") && file.words.has(w))) continue;
    const nameScore = name.words.size ? shared / name.words.size : 0;
    let variantId: string | undefined, sizeScore = 0;
    for (const v of family.variants) {
      const size = nameTokens(v.variant.split("|")[0]);
      if (!size.measures.size) continue;
      const hits = [...size.measures].filter(m => file.measures.has(m)).length;
      const score = hits / size.measures.size;
      if (score > sizeScore) { sizeScore = score; variantId = v.id; }
    }
    // Product identity first; a matching size only breaks ties between equally named products.
    const score = nameScore * 10 + (sizeScore >= 1 ? 1 : 0);
    const confidence = sizeScore >= 1 && nameScore >= 0.5 ? "High" : nameScore >= 0.5 ? "Medium" : "Low";
    if (!best || score > best.score) best = { familyId: family.id, ...(sizeScore >= 1 ? { variantId } : {}), confidence, score };
  }
  return best && best.confidence !== "Low" ? best : null;
}

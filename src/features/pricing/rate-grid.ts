import type { Workspace } from "../../model.ts";
import { cleanPriceInput, normalizeRate, validPrice } from "../../pricing.ts";
import { mrpFields } from "../../../shared/mrp.mjs";

export type RateEdit = { id: string; purchase: string; rate: string; mrp?: string };
export type RateChange = { id: string; familyId: string; name: string; brand?: string; variant: string; unit: string; beforePurchase: string; beforeRate: string; purchase: string; rate: string; beforeMrp: string; mrp: string };
export function previewRateGrid(workspace: Workspace, edits: RateEdit[]): RateChange[] {
  if (edits.length > 2000) throw Error("Review up to 2,000 variants at a time.");
  const byId = new Map(workspace.families.flatMap(f => f.variants.map(v => [v.id, { f, v }] as const)));
  const seen = new Set<string>();
  const changes: RateChange[] = [];
  for (const edit of edits) {
    if (seen.has(edit.id)) throw Error("A variant appears more than once.");
    seen.add(edit.id);
    const match = byId.get(edit.id);
    if (!match) throw Error("A selected variant no longer exists. Reopen the rate grid.");
    const { f, v } = match;
    const cost = cleanPriceInput(edit.purchase), rate = cleanPriceInput(edit.rate), mrp = cleanPriceInput(edit.mrp ?? "");
    if ((cost && !validPrice(cost)) || (rate && !validPrice(rate)) || (mrp && !validPrice(mrp))) throw Error(f.name + " / " + v.variant + ": enter a positive price with up to two decimal places.");
    const purchase = cost ? normalizeRate(cost, v.purchase) : v.purchase;
    const selling = rate ? normalizeRate(rate, v.rate) : v.rate;
    const nextMrp = mrp ? normalizeRate(mrp, v.mrp ?? "") : v.mrp ?? "";
    if (purchase === v.purchase && selling === v.rate && nextMrp === (v.mrp ?? "")) continue;
    changes.push({ id:v.id, familyId:f.id, name:f.name, ...(v.brand?{brand:v.brand}:{}), variant:v.variant, unit:v.unit, beforePurchase:v.purchase, beforeRate:v.rate, purchase, rate:selling, beforeMrp:v.mrp??"", mrp:nextMrp });
  }
  return changes;
}
export function applyRateGrid(workspace: Workspace, preview: RateChange[], at: string): Workspace {
  const verified = previewRateGrid(workspace, preview.map(r => ({ id:r.id, purchase:r.purchase, rate:r.rate, mrp:r.mrp })));
  if (JSON.stringify(verified) !== JSON.stringify(preview)) throw Error("Rates changed after preview. Reopen and review the latest prices.");
  const changes = new Map(verified.map(r => [r.id,r]));
  return {...workspace, families:workspace.families.map(f => {
    if (!f.variants.some(v => changes.has(v.id))) return f;
    return {...f,variants:f.variants.map(v => {
      const change=changes.get(v.id);
      if (!change) return v;
      return {...v,...mrpFields(change.mrp,v,at),purchase:change.purchase,rate:change.rate,history:v.rate===change.rate?v.history:[...v.history,{at,rate:change.rate}]};
    })};
  })};
}

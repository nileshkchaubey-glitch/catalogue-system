import { validPrice } from "./quote-pricing.mjs";
import { sameValue } from "./workspace-records.mjs";
const instant = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString()===value;
const amount = value => value === "" || validPrice(value);
// Legacy records omit both fields. Explicit clearing retains the independent
// MRP history. Selling price and purchase price are never inferred from MRP.
export function validMrp(variant) {
  if (!Object.hasOwn(variant,"mrp") && !Object.hasOwn(variant,"mrpHistory")) return true;
  const {mrp,mrpHistory}=variant;
  return amount(mrp) && Array.isArray(mrpHistory) && mrpHistory.length > 0 &&
    mrpHistory.every((event,i) => event && Object.keys(event).length===2 &&
      instant(event.at) && amount(event.mrp) && (i ? event.mrp!==mrpHistory[i-1].mrp : event.mrp!=="")) &&
    mrpHistory.at(-1).mrp===mrp;
}
export function mrpFields(value,previous,at) {
  const before=previous?.mrp??"";
  const requested=value===undefined?before:value.trim();
  if(!amount(requested)) throw Error("Enter a positive MRP with up to two decimal places, or leave it blank.");
  const mrp=requested&&before&&Number(requested)===Number(before)?before:requested?Number(requested).toFixed(2):"";
  if(mrp===before) return previous&&Object.hasOwn(previous,"mrp")?{mrp:before,mrpHistory:previous.mrpHistory}:{};
  if(!instant(at)) throw Error("Invalid MRP change time.");
  return {mrp,mrpHistory:[...(previous?.mrpHistory??[]),{at,mrp}]};
}
export function validMrpTransition(previous,next) {
  if(!validMrp(next)) return false;
  // Archived restores can carry prior history. Independent database audit and
  // archive-restore acceptance remain release gates.
  if(!previous) return true;
  if(!validMrp(previous)) return false;
  const prior=previous.mrpHistory??[],after=next.mrpHistory??[];
  if(prior.some((event,index)=>!sameValue(event,after[index])))return false;
  const changed=(previous.mrp??"")!==(next.mrp??"");
  if(!changed)return sameValue(previous.mrp,next.mrp)&&sameValue(prior,after);
  return after.length===prior.length+1;
}
export function validWorkspaceMrpTransition(previous,next) {
  const before=new Map(previous.families.flatMap(f=>f.variants.map(v=>[v.id,v])));
  return next.families.every(f=>f.variants.every(v=>validMrpTransition(before.get(v.id),v)));
}
export function aboveMrp(rate,mrp) {
  return validPrice(rate)&&validPrice(mrp)&&Number(rate)>Number(mrp);
}

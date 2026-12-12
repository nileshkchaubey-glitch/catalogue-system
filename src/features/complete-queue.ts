// "Complete one by one": open incomplete products in order, then move to the next after each save.
import { variantsOf, type Family } from "../model.ts";
import { validPrice } from "../pricing.ts";

// A product still needs work when any size lacks a photo, a valid selling rate or the Ready tick.
export function needsWork(family: Family): boolean {
  return variantsOf(family).some(v => !v.photo || !v.rate || !validPrice(v.rate) || !v.ready);
}

// Next product in the queue that still exists and still needs work, plus the queue after it.
export function nextInQueue(families: Family[], queue: string[]): { family: Family; rest: string[] } | null {
  for (let i = 0; i < queue.length; i++) {
    const family = families.find(f => f.id === queue[i]);
    if (family && needsWork(family)) return { family, rest: queue.slice(i + 1) };
  }
  return null;
}

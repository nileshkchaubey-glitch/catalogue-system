// "Complete one by one": open incomplete products in order, then move to the next after each save.
import type { Family } from "../model.ts";
import { readyMissing } from "../../shared/ready-gate.mjs";

// A product still needs work when any size lacks a photo, a valid selling rate or the Ready tick.
export function needsWork(family: Family): boolean {
  return family.variants.some(v => !v.ready || readyMissing(family, v).length > 0);
}

// Next product in the queue that still exists and still needs work, plus the queue after it.
export function nextInQueue(families: Family[], queue: string[]): { family: Family; rest: string[] } | null {
  for (let i = 0; i < queue.length; i++) {
    const family = families.find(f => f.id === queue[i]);
    if (family && needsWork(family)) return { family, rest: queue.slice(i + 1) };
  }
  return null;
}

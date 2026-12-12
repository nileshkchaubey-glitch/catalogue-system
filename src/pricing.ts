import { validPrice } from "../shared/quote-pricing.mjs";
export { markedUp, validPrice } from "../shared/quote-pricing.mjs";

export function normalizeRate(value: string, previous: string) {
  if (!value) return "";
  return previous && Number(value) === Number(previous)
    ? previous
    : Number(value).toFixed(2);
}

// Tidy what a person types or pastes into a price box. Only safe changes are made:
// a leading rupee mark (₹ / Rs / INR), a trailing "/-", and commas that are clearly
// thousands separators (1,250 · 12,500 · 1,00,000). Anything unclear, such as "12,50"
// or "1 250", is left alone so the normal price check still rejects it. This avoids
// silently saving a price 100 times too high or low.
const groupedAmount = /^(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})+,\d{3})(\.\d+)?$/;
export function cleanPriceInput(text: string): string {
  let value = text.trim().replace(/^(?:₹|rs\.?|inr)\s*/i, "").replace(/\s*\/[-=]$/, "").trim();
  if (groupedAmount.test(value)) value = value.replace(/,/g, "");
  return value;
}

// True when the selling rate is lower than the purchase cost. Needs both to be valid prices.
export function belowCost(rate: string | undefined, purchase: string | undefined): boolean {
  const sell = (rate ?? "").trim(), cost = (purchase ?? "").trim();
  return validPrice(sell) && validPrice(cost) && Number(sell) < Number(cost);
}

export const belowCostMessage = "Selling rate is below purchase cost. Check both prices.";

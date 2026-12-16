import type { shareCardProducts, BuyerContact } from "../../../shared/buyer-projection.mjs";
import { loadBuyerPhoto } from "../../buyer-share-photos";
import { money } from "../../model";

export type CardSize = ReturnType<typeof shareCardProducts>[number];
export type Card = {
  sizes: CardSize[];
  prices: boolean;
  businessName: string;
  contact?: BuyerContact;
  date: string;
};

function priceLabel(size: CardSize) {
  return size.price && !size.askForRate ? money(size.price) + " / " + size.unit.toLowerCase() : "Ask for quote";
}

const details = (size: CardSize) => [size.variant || "Single size", size.unit,
  size.itemsPerPack && size.itemsPerPack + " per pack"].filter(Boolean).join(" · ");

function contactLines(contact?: BuyerContact) {
  if (!contact) return [];
  return [
    [contact.whatsapp && "WhatsApp +" + contact.whatsapp,
      contact.phone && contact.phone !== contact.whatsapp && "Call +" + contact.phone].filter(Boolean).join("   ·   "),
    [contact.address, contact.city].filter(Boolean).join(", "),
  ].filter(Boolean);
}

export function cardMessage(card: Card) {
  const product = card.sizes[0];
  return [card.businessName, [product.name, product.brand].filter(Boolean).join(" · "),
    ...card.sizes.map(size => details(size) + (card.prices ? " — " + priceLabel(size) : "")),
    ...contactLines(card.contact)].join("\n");
}

// Decode only the public contact logo, never an owner-supplied external URL.
async function logoImage(uri?: string) {
  if (!uri?.startsWith("data:image/jpeg;base64,")) return;
  const img = new Image();
  img.src = uri;
  await img.decode();
  return img;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(/\s+/)) {
    const candidate = row ? row + " " + word : word;
    if (ctx.measureText(candidate).width <= width) { row = candidate; continue; }
    if (row) rows.push(row);
    row = "";
    for (const ch of word) {
      if (row && ctx.measureText(row + ch).width > width) {
        rows.push(row);
        row = "";
      }
      row += ch;
    }
  }
  if (row) rows.push(row);
  return rows;
}

function contain(ctx: CanvasRenderingContext2D, img: ImageBitmap | HTMLImageElement,
  x: number, y: number, width: number, height: number) {
  const scale = Math.min(width / img.width, height / img.height);
  const w = img.width * scale, h = img.height * scale;
  ctx.drawImage(img, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

// Only the selected buyer-safe fields are drawn. No original JPEG metadata,
// buyer token, internal photo path or customer details leave the editor.
export async function renderSnapshot(card: Card, profileId: string, signal: AbortSignal) {
  const { sizes, businessName, contact, prices, date } = card;
  const first = sizes[0];
  const multi = sizes.length > 1;
  const logo = await logoImage(contact?.logo);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Image unavailable");
  const ink = "#142249", teal = "#076b5d", indigo = "#4842ba";
  const heading = [first.brand, first.category].filter(Boolean).join("   /   ");
  function paragraph(text: string, font: string, width: number) {
    ctx!.font = font;
    return wrap(ctx!, text, width);
  }
  const title = paragraph(first.name, "bold 54px Arial", 960);
  const category = paragraph(heading, "bold 30px Arial", 960);
  const business = paragraph(businessName, "bold 36px Arial", logo ? 575 : 720);
  const contacts = contactLines(contact).flatMap(line => paragraph(line, "30px Arial", 960));
  const header = Math.max(148, business.length * 46 + 56);
  const rows = sizes.map(size => {
    const lines = paragraph(details(size), "bold 36px Arial", multi ? 690 : 920);
    return { size, lines, height: Math.max(multi ? 218 : 118, lines.length * 46 + (prices ? 114 : 64)) };
  });
  const photoHeight = multi ? 0 : 565;
  const top = header + 76 + category.length * 40 + title.length * 64 + photoHeight;
  const footer = contacts.length ? contacts.length * 42 + 56 : 0;
  canvas.height = top + rows.reduce((n, row) => n + row.height, 0) + 44 + footer;

  const block = (color: string, y: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, canvas.width, h);
  };
  function text(lines: string[], x: number, y: number, font: string, color: string, lineHeight: number) {
    ctx!.font = font;
    ctx!.fillStyle = color;
    lines.forEach((line, i) => ctx!.fillText(line, x, y + i * lineHeight));
  }

  block("#fff", 0, canvas.height);
  block("#f1f2ff", 0, header);
  block(indigo, 0, 12);
  if (logo) contain(ctx, logo, 48, 25, 120, header - 45);
  text(business, logo ? 196 : 56, header / 2 + 18 - (business.length - 1) * 23, "bold 36px Arial", ink, 46);
  text([date], 804, header / 2 + 14, "28px Arial", "#485279", 36);
  text(category, 60, header + 61, "bold 30px Arial", indigo, 40);
  text(title, 58, header + 87 + category.length * 40, "bold 54px Arial", ink, 64);

  let y = top;
  // One full-size image at a time keeps peak memory down on phones.
  for (const { size, lines, height } of rows) {
    signal.throwIfAborted();
    const bitmap = await loadBuyerPhoto(size.photo, profileId);
    try {
      signal.throwIfAborted();
      ctx.fillStyle = prices ? "#e8f8f3" : "#f2f5fc";
      ctx.beginPath();
      ctx.roundRect(40, y, 1000, height - 14, 24);
      ctx.fill();
      if (multi) contain(ctx, bitmap, 62, y + 18, 180, height - 50);
      else contain(ctx, bitmap, 60, y - photoHeight - 10, 960, photoHeight - 18);
    } finally { bitmap.close(); }
    const x = multi ? 270 : 80;
    const baseline = y + (height - lines.length * 46 - (prices ? 54 : 0)) / 2 + 27;
    text(lines, x, baseline, "bold 36px Arial", ink, 46);
    if (prices) {
      ctx.fillStyle = teal;
      ctx.font = "bold 42px Arial";
      ctx.fillText(priceLabel(size), x, baseline + lines.length * 46 + 12, 988 - x);
    }
    y += height;
  }
  block(ink, canvas.height - footer, footer);
  text(contacts, 60, canvas.height - footer + 57, "30px Arial", "#ffffff", 42);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw Error("Image unavailable");
  const name = [businessName, first.name, first.brand, multi ? "sizes" : first.variant]
    .filter(Boolean).join("-").replace(/[^a-z0-9-]+/gi, "-").slice(0, 100);
  return new File([blob], name + (prices ? "-rates" : "") + ".png", { type: "image/png" });
}

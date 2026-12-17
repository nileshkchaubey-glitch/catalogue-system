import type { Family, Variant, Workspace } from "../src/model";
export type BuyerContact = { whatsapp?: string; city?: string; phone?: string; address?: string; description?: string; logo?: string };
export function validBuyerContact(value: unknown): boolean;
export type SharePayload = { businessName: string; title: string; rates?: boolean; contact?: BuyerContact; date?: string; total?: string; photos?: string[];
  items: ({ group?: number; name: string; category?: string; brand?: string; variant: string; unit: string;
    quantity?: string; rate?: string; subtotal?: string; photoIndex?: number } & BuyerDetails)[] };
export type BuyerDetails = { price?: string; askForRate?: boolean; itemsPerPack?: number; packsPerCarton?: number; minOrder?: number; minOrderUnit?: string; stockStatus?: string };
export function buyerDetails(value: Record<string, unknown>): BuyerDetails;
export function buyerProducts(workspace: Workspace, collection: string): ({
  id: string; familyId: string; name: string; category: string; brand?: string;
  variant: string; unit: string; photo: string; gallery: string[];
} & BuyerDetails)[];
export function shareCardProducts(workspace: Workspace): ReturnType<typeof buyerProducts>;
export function customerProducts(workspace: Workspace, customerId: string): ReturnType<typeof buyerProducts>;
export function buyerProjection(workspace: Workspace, businessName: string,
  selection: { collection?: string; quoteId?: string; photos?: Record<string, string>; rates?: boolean }):
  { payload: SharePayload; customerId?: string; recipientPhone?: string };
export function customerCatalogueProjection(workspace: Workspace, businessName: string, customerId: string, options?: { rates?: boolean; photos?: Record<string, string> }):
  { payload: SharePayload; customerId: string; recipientPhone: string };
export function collectionEligibility(workspace: Workspace, collection: string): {
  members: number; ready: number; draft: number; missingPhoto: number; photoReview: number;
  review: { family: Family; variant: Variant; reason: string }[];
};
export const testCatalogueContact: Readonly<{ name: string; destination: string }>;
export const testCatalogueMessage: string;
export function isTestHandoffDialing(dialing: unknown): dialing is string;
export function testHandoffDestination(phone: unknown, dialing: unknown): string | null;
export function maskTestHandoffDestination(destination: string, dialing: string): string;
export function testCatalogueLink(origin: string, bearer: string): string;
export function testHandoffMessage(link: string): string;
export function testHandoffWhatsAppUrl(origin: string, bearer: string, destination: string): string;
export function testCataloguePayload(): SharePayload;

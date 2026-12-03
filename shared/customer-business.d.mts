export const BUSINESS_TYPES: readonly string[];
export const CUSTOMER_STATUSES: readonly string[];
export function validCustomerLocation(value:unknown):boolean;
export function validCustomerBusiness(customer:{city?:unknown;area?:unknown;businessType?:unknown;customerStatus?:unknown}):boolean;

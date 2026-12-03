import type { ExtractionProposalV1 } from "../src/features/product-entry/extraction-contract";
export type PdfBatchSource={sha256:string;kind:ExtractionProposalV1["source"]["kind"];pageCount:number};
export function pdfBatchSource(sha256:string,kind:ExtractionProposalV1["source"]["kind"],pageCount:number):PdfBatchSource;
export function pdfBatchPrompt(source:PdfBatchSource,categories:string[]):string;
export function mergePdfPageResults(source:PdfBatchSource,result:unknown):ExtractionProposalV1;

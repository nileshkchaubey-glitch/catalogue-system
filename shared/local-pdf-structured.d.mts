import type {PdfBatchSource} from "./pdf-page-proposals.mjs";
import type {PdfTextPage} from "./pdf-text-evidence.mjs";
import type {ExtractionProposalV1} from "../src/features/product-entry/extraction-contract";
export function parseLocalPdfProducts(source:PdfBatchSource,pages:PdfTextPage[],categories:string[]):ExtractionProposalV1;

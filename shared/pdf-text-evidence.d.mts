export type PdfTextPage={page:number;text:string;limited:boolean;unreadable:boolean;ocr?:boolean};
export function formatPdfTextEvidence(sha256:string,pageCount:number,pages:PdfTextPage[]):{text:string;warnings:{page:number;status:string}[]};

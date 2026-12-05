import { fullExcelColumns, packingExcelColumns, excelColumns, mrpExcelColumns, legacyExcelColumns, previewCatalogueExcel } from "../../catalogue-excel.ts";
import type { Workspace } from "../../model.ts";
export function readCataloguePasteCells(source:string) {
  if(source.length>1_000_000)throw Error("Paste a smaller batch (up to 2,000 rows).");
  const normalized=source.replace(/\r\n/g,"\n");
  // AI responses may wrap the exact TSV in one code fence. Preserve tabs, including trailing blank cells.
  const fenced=/^\s*```(?:tsv|text)?[ \t]*\n([\s\S]*?)\n```[ \t]*\s*$/i.exec(normalized);
  const rows=(fenced?.[1]??normalized).split("\n").filter(line=>line.trim()).map(line=>line.split("\t").map(c=>c.trim()));
  if(!rows.length)throw Error("Paste product rows from Excel.");
  return rows;
}
export function previewCataloguePaste(workspace:Workspace,source:string,at:string) {
  const rows=readCataloguePasteCells(source);
  const fullFormats=[excelColumns,mrpExcelColumns,legacyExcelColumns];
  const formats=[...fullFormats,...fullFormats.map(columns=>columns.slice(2))];
  const explicitFormats=[fullExcelColumns,fullExcelColumns.slice(2),packingExcelColumns,packingExcelColumns.slice(2),...formats];
  const explicit=explicitFormats.find(columns=>rows[0].length===columns.length&&columns.every((c,i)=>c===rows[0][i]));
  // Eight headerless columns retain their original meaning: two IDs plus
  // the six legacy fields. New eight-column quick paste requires a header.
  const columns=explicit??formats.find(columns=>columns.length===rows[0].length);
  if(!columns)throw Error("Row 1: expected 6 or 7 columns for new products (8 with a Brand header), or 8–10 columns with IDs. Include the template header for SKU and packing columns.");
  const full=columns[0]==="Product ID";
  const header=full?columns:["Product ID","Variant ID",...columns];
  const body=explicit?rows.slice(1):rows;
  if(!body.length||body.length>2000)throw Error("Paste 1–2,000 data rows.");
  const minimum=full?8:6;
  const mapped=body.map((row,i)=>{
    if(row.length>columns.length||row.length<minimum)throw Error("Row "+(i+1)+": expected "+columns.length+" tab-separated columns, including blank cells.");
    return full?row:["","",...row];
  });
  return previewCatalogueExcel(workspace,[header,...mapped],at);
}

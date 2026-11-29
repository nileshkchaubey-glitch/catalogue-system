import { excelColumns, legacyExcelColumns, previewCatalogueExcel } from "../../catalogue-excel.ts";
import type { Workspace } from "../../model.ts";
export function previewCataloguePaste(workspace:Workspace,source:string,at:string) {
  if(source.length>1_000_000)throw Error("Paste a smaller batch (up to 2,000 rows).");
  const rows=source.replace(/\r\n/g,"\n").split("\n").filter(line=>line.trim()).map(line=>line.split("\t").map(c=>c.trim()));
  if(!rows.length)throw Error("Paste product rows from Excel.");
  const formats=[excelColumns,legacyExcelColumns,excelColumns.slice(2),legacyExcelColumns.slice(2)];
  const sameHeader=(columns:string[])=>rows[0].length===columns.length&&columns.every((c,i)=>c===rows[0][i]);
  const explicit=formats.find(sameHeader);
  const columns=explicit??formats.find(columns=>columns.length===rows[0].length);
  if(!columns)throw Error("Row 1: expected 6 or 7 columns for new products, or 8 or 9 columns with IDs.");
  const full=columns[0]==="Product ID";
  const hasMrp=columns.at(-1)==="MRP (INR)";
  const body=explicit?rows.slice(1):rows;
  if(!body.length||body.length>2000)throw Error("Paste 1–2,000 data rows.");
  const mapped=body.map((row,i)=>{
    if(row.length!==columns.length && !(hasMrp&&row.length===columns.length-1))throw Error("Row "+(i+1)+": expected "+columns.length+" tab-separated columns, including blank cells.");
    return full?row:["","",...row];
  });
  return previewCatalogueExcel(workspace,[hasMrp?excelColumns:legacyExcelColumns,...mapped],at);
}

import { excelColumns, previewCatalogueExcel } from "../../catalogue-excel.ts";
import type { Workspace } from "../../model.ts";

const quickColumns=excelColumns.slice(2);
export function previewCataloguePaste(workspace:Workspace, source:string, at:string) {
  if(source.length>1_000_000)throw Error("Paste a smaller batch (up to 2,000 rows).");
  const rows=source.replace(/\r\n/g,"\n").split("\n").filter(line=>line.trim()).map(line=>line.split("\t").map(c=>c.trim()));
  if(!rows.length)throw Error("Paste product rows from Excel.");
  const isHeader=(columns:string[])=>rows[0].length===columns.length&&columns.every((c,i)=>c===rows[0][i]);
  const full=isHeader(excelColumns)||rows[0].length===8;
  const header=full?excelColumns:quickColumns;
  const body=isHeader(header)?rows.slice(1):rows;
  if(!body.length||body.length>2000)throw Error("Paste 1–2,000 data rows.");
  const mapped=body.map((row,i)=>{
    if(row.length!==header.length)throw Error("Row "+(i+1)+": expected "+header.length+" tab-separated columns, including blank cells.");
    return full?row:["","",...row];
  });
  return previewCatalogueExcel(workspace,[excelColumns,...mapped],at);
}

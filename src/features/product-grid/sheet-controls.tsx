import type { KeyboardEvent } from "react";
import { Dialog } from "../../ui";
import type { Line } from "./grid";

const focusables = 'input[type=checkbox],button.pg-shot,input[data-cell],select,button.pg-catalogues';
export const columns = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>(focusables)];

export function focusGridCell(row: HTMLElement | undefined, column: number) {
  if (!row) return;
  const cell = columns(row)[column];
  if (!cell) return;
  cell.focus({preventScroll:true});
  if (cell instanceof HTMLInputElement && cell.type==="text") cell.select();
  cell.scrollIntoView({block:"nearest",inline:"nearest"});
}

export function nextMissing(rows: Line[], from: number) {
  for (let offset=1; offset<=rows.length; offset++) {
    const i=(from+offset)%rows.length;
    if(!rows[i].photo&&!rows[i].file) return i;
  }
  return -1;
}

export function sheetKey(e: KeyboardEvent<HTMLTableRowElement>, index:number, move:(row:number,col:number)=>void) {
  const target=e.target;
  if(!(target instanceof HTMLElement)||e.nativeEvent.isComposing||e.defaultPrevented)return;
  const fields=columns(e.currentTarget);
  const col=fields.indexOf(target);
  if(col<0)return;
  const input=target instanceof HTMLInputElement && target.type==="text";
  const select=target instanceof HTMLSelectElement;
  const arrow=e.key.startsWith("Arrow");
  const editing=target.dataset.editing==="true";
  if(e.altKey&&e.key.toLowerCase()==="p"){
    e.preventDefault();
    e.currentTarget.querySelector<HTMLInputElement>('input[type=file]')?.click();
    return;
  }
  if(e.ctrlKey||e.metaKey)return;
  if(e.key==="F2"&&(input||select)){
    e.preventDefault();
    target.dataset.editing="true";
    if(input)target.setSelectionRange(target.value.length,target.value.length);
    if(select)target.showPicker?.();
    return;
  }
  if(e.key==="Escape"&&editing){
    e.preventDefault();delete target.dataset.editing;
    if(input)target.select();
    return;
  }
  if(e.key===" "&&e.shiftKey&&!editing){
    e.preventDefault();fields[0].click();return;
  }
  if(e.key==="Enter"&&input){
    e.preventDefault();delete target.dataset.editing;
    move(index+(e.shiftKey?-1:1),col);return;
  }
  if(!arrow || (e.shiftKey&&input))return;
  // Preserve native text editing and dropdown choices. Alt+Left/Right always move.
  if(select && e.altKey && e.key==="ArrowDown")return;
  if(editing&&!e.altKey&&(select||e.key==="ArrowLeft"||e.key==="ArrowRight"))return;
  e.preventDefault();
  const dx=Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft");
  const dy=Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp");
  if(col+dx>=0&&col+dx<fields.length)move(index+dy,col+dx);
}

export function Shortcuts({close}:{close:()=>void}) {
  const items=[
    ["Ctrl + K","Search products"],["Enter in search","Jump to the first result"],
    ["Arrows","Move between cells"],["F2","Edit text or open a list"],
    ["Enter / Shift + Enter","Move down or up from a text cell"],
    ["Alt + ← / →","Leave text and move sideways"],["Shift + Space","Select a row outside text editing"],
    ["Alt + P","Choose a photo for this size"],["Ctrl + V","Paste a photo or a column of rates"],
    ["F8","Next missing photo in these results"],["Ctrl + Enter","Add a product"],
    ["Ctrl + S","Review and save"],["Esc","End editing, close a dialog or leave the sheet"]
  ];
  return <Dialog title="Sheet shortcuts" close={close}>
    <div className="pg-editor pg-keys">
      {items.map(([key,action])=><div key={key}><kbd>{key}</kbd><span>{action}</span></div>)}
      <p>Drop one JPG, PNG or WebP anywhere on the matching row. Review the preview before saving.</p>
      <button className="primary" onClick={close}>Done</button>
    </div>
  </Dialog>;
}

// Accept real clipboard and local files only. Do not send supplier links to a proxy.
export function imageTransfer(data:DataTransfer) {
  return data.types.some(t=>t==="Files" || t==="text/uri-list" || t==="text/html");
}
export function imageFile(data:DataTransfer) {
  if(data.files.length!==1)throw Error(data.files.length?
    "Drop one image per size. No photos were changed.":
    "This is a link. Copy the image itself and press Ctrl+V in the row, or drop a saved image file.");
  return data.files[0];
}

export function tone(value:string) {
  let code=0;
  for(const ch of value)code=(code*31+ch.charCodeAt(0))%997;
  return code%6;
}

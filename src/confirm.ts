import { registerBackLayer } from "./workspace-history";
// A native modal keeps focus inside the decision and returns it to the invoking control.
export function confirmAction(message:string):Promise<boolean>{
 return decide(message,[{label:"Cancel",value:false},{label:"Confirm",value:true}],false);
}
export function chooseEntryExit():Promise<"edit"|"discard"|"keep">{
 return decide("Your product entry has unsaved changes. Keep a private recovery draft for later, keep editing (and use Save Draft or Save & Next), or discard this entry.",[{label:"Keep editing",value:"edit"},{label:"Discard",value:"discard"},{label:"Keep for later",value:"keep"}],"edit");
}
export function chooseProductExit():Promise<"edit"|"discard"|"save"> {
  return decide("You have unsaved edits. Save Draft saves the changes and sets edited sizes to Draft. Discard keeps the last saved product.", [
    {label:"Keep Editing",value:"edit"}, {label:"Discard",value:"discard"}, {label:"Save Draft",value:"save"},
  ], "edit");
}
function decide<T>(message:string,choices:{label:string;value:T}[],cancelValue:T):Promise<T>{
 if(document.querySelector('dialog[data-confirm]'))return Promise.resolve(cancelValue);
 return new Promise(resolve=>{
 const dlg=document.createElement('dialog');dlg.dataset.confirm='true';dlg.className='decision';dlg.setAttribute('aria-label','Confirm action');
 const title=document.createElement('h2');title.textContent='Confirm action';const p=document.createElement('p');p.textContent=message;
 const footer=document.createElement('footer');
 const removeLayer = registerBackLayer(() => finish(cancelValue));
 function finish(value:T){removeLayer();dlg.close();dlg.remove();resolve(value)}
 choices.forEach((choice,index)=>{const button=document.createElement('button');button.type='button';button.textContent=choice.label;button.className=index===choices.length-1?'primary':'secondary';button.autofocus=index===0;button.onclick=()=>finish(choice.value);footer.append(button)});
 dlg.oncancel=e=>{e.preventDefault();finish(cancelValue)};dlg.append(title,p,footer);document.body.append(dlg);dlg.showModal();
 });
}
